import type { ModuleContext } from '#core';
import {
  entersState,
  getVoiceConnection,
  getVoiceConnections,
  joinVoiceChannel,
  VoiceConnectionStatus,
  type VoiceConnection,
} from '@discordjs/voice';
import type { Guild } from 'discord.js';
import { MusicRepository } from './repository.js';

export const timing = {
  /** How long a connection may take to become ready. */
  readyMs: 20_000,
  /** After a drop, how long Discord gets to reconnect on its own. */
  recoverMs: 5_000,
  /** Waits before each attempt to get back into the home channel; the last one repeats. */
  rejoinMs: [10_000, 30_000, 60_000, 120_000, 300_000],
};

/**
 * Keeps the bot in voice channels. One per module context. Connections are
 * made with `@discordjs/voice`, which handles Discord's voice encryption (DAVE).
 */
export class VoiceService {
  private readonly watched = new WeakSet<VoiceConnection>();
  private readonly retries = new Map<string, NodeJS.Timeout>();
  /** Failed attempts in a row to get back home; reset once the bot is in again. */
  private readonly attempts = new Map<string, number>();
  /** Guilds the bot is leaving on purpose, so the voice event is not read as a kick. */
  private readonly leaving = new Set<string>();
  /** The channel the bot last asked to be in, so its own moves are not read as a member moving it. */
  private readonly intended = new Map<string, string>();
  private stopped = false;

  constructor(private readonly ctx: ModuleContext) {}

  /** Joins (or stays in) a channel and waits until the connection is ready. */
  async connect(guild: Guild, channelId: string): Promise<VoiceConnection> {
    this.cancelRetry(guild.id);
    this.leaving.delete(guild.id);
    this.intended.set(guild.id, channelId);
    const existing = getVoiceConnection(guild.id);
    if (
      existing &&
      existing.joinConfig.channelId === channelId &&
      existing.state.status === VoiceConnectionStatus.Ready
    ) {
      return existing;
    }
    const connection = joinVoiceChannel({
      guildId: guild.id,
      channelId,
      adapterCreator: guild.voiceAdapterCreator,
      selfDeaf: true,
    });
    this.watch(guild.id, connection);
    try {
      await entersState(connection, VoiceConnectionStatus.Ready, timing.readyMs);
    } catch (error) {
      this.leaving.add(guild.id);
      connection.destroy();
      throw error;
    }
    this.attempts.delete(guild.id);
    return connection;
  }

  /** Leaves the guild's voice channel, if any. */
  disconnect(guildId: string): boolean {
    this.cancelRetry(guildId);
    this.intended.delete(guildId);
    const connection = getVoiceConnection(guildId);
    if (!connection) return false;
    this.leaving.add(guildId);
    connection.destroy();
    return true;
  }

  /** True once if the bot itself started leaving this guild's channel. */
  consumeLeaving(guildId: string): boolean {
    return this.leaving.delete(guildId);
  }

  /** True when the bot itself asked to be in this channel (music moving it, or returning home). */
  isOwnMove(guildId: string, channelId: string): boolean {
    return this.intended.get(guildId) === channelId;
  }

  /** A member moved the bot: that channel is now where it should be. */
  noteMoved(guildId: string, channelId: string): void {
    this.intended.set(guildId, channelId);
  }

  isConnected(guildId: string): boolean {
    const status = getVoiceConnection(guildId)?.state.status;
    return status !== undefined && status !== VoiceConnectionStatus.Destroyed;
  }

  /** Shutdown: leave every channel but keep 24/7 on, so the bot comes back after the restart. */
  destroyAll(): void {
    this.stopped = true;
    for (const timer of this.retries.values()) clearTimeout(timer);
    this.retries.clear();
    for (const connection of getVoiceConnections().values()) {
      this.leaving.add(connection.joinConfig.guildId);
      connection.destroy();
    }
  }

  /** Brings the bot back to its home channel (startup, or after the connection was lost). */
  async returnHome(guildId: string): Promise<void> {
    if (this.stopped) return;
    const repo = new MusicRepository(this.ctx.db);
    const state = repo.get(guildId);
    if (!state?.is247 || !state.homeChannelId) return;
    if (!this.ctx.handlesGuild(guildId) || !this.ctx.isEnabled(guildId)) return;
    const guild = this.ctx.client.guilds.cache.get(guildId);
    if (!guild) return;
    const channel = guild.channels.cache.get(state.homeChannelId);
    if (!channel?.isVoiceBased()) {
      repo.stop(guildId, Date.now());
      this.ctx.logger.warn(
        { guildId, channelId: state.homeChannelId },
        '24/7 channel is gone; 24/7 turned off',
      );
      return;
    }
    try {
      await this.connect(guild, channel.id);
      this.ctx.logger.info({ guildId, channelId: channel.id }, 'in 24/7 channel');
    } catch (error) {
      this.ctx.logger.warn({ err: error, guildId }, 'could not join 24/7 channel; retrying');
      this.scheduleReturn(guildId);
    }
  }

  private watch(guildId: string, connection: VoiceConnection): void {
    if (this.watched.has(connection)) return;
    this.watched.add(connection);
    // Without a listener, an 'error' event (e.g. a failed DNS lookup of the voice server
    // while the network is down) is thrown and takes the whole bot down. The library
    // reconnects by itself; a lost connection then goes through 'disconnected' below.
    connection.on('error', (error) => {
      this.ctx.logger.warn({ err: error, guildId }, 'voice connection error');
    });
    connection.on(VoiceConnectionStatus.Disconnected, () => {
      // Discord often recovers by itself (e.g. after the bot was moved); give it a moment.
      Promise.race([
        entersState(connection, VoiceConnectionStatus.Signalling, timing.recoverMs),
        entersState(connection, VoiceConnectionStatus.Connecting, timing.recoverMs),
      ]).catch(() => {
        if (connection.state.status !== VoiceConnectionStatus.Destroyed) connection.destroy();
        this.scheduleReturn(guildId);
      });
    });
  }

  private scheduleReturn(guildId: string): void {
    if (this.stopped || this.retries.has(guildId)) return;
    const state = new MusicRepository(this.ctx.db).get(guildId);
    if (!state?.is247) return;
    const attempt = (this.attempts.get(guildId) ?? 0) + 1;
    this.attempts.set(guildId, attempt);
    const delay = timing.rejoinMs[Math.min(attempt, timing.rejoinMs.length) - 1] ?? 300_000;
    const timer = setTimeout(() => {
      this.retries.delete(guildId);
      void this.returnHome(guildId);
    }, delay);
    timer.unref();
    this.retries.set(guildId, timer);
  }

  private cancelRetry(guildId: string): void {
    clearTimeout(this.retries.get(guildId));
    this.retries.delete(guildId);
  }
}

const services = new WeakMap<ModuleContext, VoiceService>();

export function voiceFor(ctx: ModuleContext): VoiceService {
  let service = services.get(ctx);
  if (!service) {
    service = new VoiceService(ctx);
    services.set(ctx, service);
  }
  return service;
}
