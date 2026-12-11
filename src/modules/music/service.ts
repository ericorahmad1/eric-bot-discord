import type { ModuleContext } from '#core';
import { ChannelType, type Guild } from 'discord.js';
import { spawnProcess, type Spawner } from './ffmpeg.js';
import { GuildPlayer, type PlayerHost } from './player.js';
import type { Limits } from './queue.js';
import { MusicRepository } from './repository.js';
import { voiceFor } from './voice.js';
import { execRunner, YtDlp, type Runner } from './ytdlp.js';

export interface MusicTools {
  runner?: Runner;
  spawn?: Spawner;
  now?: () => number;
}

/** Module env (SPEC §12): both default to the program name on PATH. */
export interface MusicEnv {
  YTDLP_PATH: string;
  FFMPEG_PATH: string;
}

/** All music players of one module context (one per guild that is playing). */
export class MusicService implements PlayerHost {
  readonly ytdlp: YtDlp;
  readonly programs: { ffmpeg: string; ytdlp: string };
  readonly spawn: Spawner;
  readonly now: () => number;
  private readonly players = new Map<string, GuildPlayer>();

  constructor(
    readonly ctx: ModuleContext,
    tools: MusicTools = {},
  ) {
    const env = ctx.moduleEnv as Partial<MusicEnv>;
    this.now = tools.now ?? Date.now;
    this.programs = { ffmpeg: env.FFMPEG_PATH ?? 'ffmpeg', ytdlp: env.YTDLP_PATH ?? 'yt-dlp' };
    this.ytdlp = new YtDlp(this.programs.ytdlp, ctx.logger, tools.runner ?? execRunner, this.now);
    this.spawn = tools.spawn ?? spawnProcess;
  }

  get limits(): Limits {
    const music = this.ctx.botConfig.music;
    return {
      maxQueue: music.maxQueue,
      maxPerUser: music.maxPerUser,
      maxTrackMs: music.maxTrackMinutes * 60_000,
    };
  }

  get(guildId: string): GuildPlayer | undefined {
    return this.players.get(guildId);
  }

  /** Joins (or moves to) the voice channel and returns the guild's player. */
  async ensure(
    guild: Guild,
    channelId: string,
    textChannelId: string | null,
  ): Promise<GuildPlayer> {
    const connection = await voiceFor(this.ctx).connect(guild, channelId);
    let player = this.players.get(guild.id);
    if (!player) {
      player = new GuildPlayer(this, guild.id, new MusicRepository(this.ctx.db).volume(guild.id));
      this.players.set(guild.id, player);
    }
    player.attach(connection);
    if (textChannelId) player.textChannelId = textChannelId;
    return player;
  }

  release(guildId: string): void {
    this.players.get(guildId)?.destroy('released');
    this.clear(guildId);
    const voice = voiceFor(this.ctx);
    const state = new MusicRepository(this.ctx.db).get(guildId);
    if (state?.is247 && state.homeChannelId) void voice.returnHome(guildId);
    else voice.disconnect(guildId);
  }

  save(player: GuildPlayer): void {
    const snapshot = player.snapshot();
    if (!snapshot) return;
    try {
      new MusicRepository(this.ctx.db).savePlayer(player.guildId, snapshot, this.now());
    } catch (error) {
      this.ctx.logger.warn({ err: error, guildId: player.guildId }, 'music state not saved');
    }
  }

  clear(guildId: string): void {
    try {
      new MusicRepository(this.ctx.db).clearPlayer(guildId, this.now());
    } catch (error) {
      this.ctx.logger.warn({ err: error, guildId }, 'music state not cleared');
    }
  }

  /** Every 15 s: remember how far each track got (SPEC §10). */
  savePositions(): void {
    const repo = new MusicRepository(this.ctx.db);
    for (const player of this.players.values()) {
      if (player.isPlaying) repo.savePosition(player.guildId, player.positionMs(), this.now());
    }
  }

  /**
   * After a start: rejoin and continue every guild that was playing, from the
   * saved position. Returns the guilds where music continues. Music is not
   * picked up when its channel is gone or nobody is in it any more.
   */
  async restoreAll(): Promise<Set<string>> {
    const repo = new MusicRepository(this.ctx.db);
    const restored = new Set<string>();
    for (const guildId of repo.savedPlayers()) {
      // The other process (dev/prod) owns this guild's saved music; leave it alone.
      if (!this.ctx.handlesGuild(guildId)) continue;
      if (await this.restore(guildId, repo)) restored.add(guildId);
      else this.clear(guildId);
    }
    return restored;
  }

  private async restore(guildId: string, repo: MusicRepository): Promise<boolean> {
    if (!this.ctx.isEnabled(guildId)) return false;
    const snapshot = repo.loadPlayer(guildId);
    const guild = this.ctx.client.guilds.cache.get(guildId);
    if (!snapshot || !guild) return false;
    const channel = guild.channels.cache.get(snapshot.voiceChannelId);
    if (channel?.type !== ChannelType.GuildVoice) return false;
    const listeners = channel.members.filter((member) => !member.user.bot).size;
    if (listeners === 0) {
      this.ctx.logger.info({ guildId }, 'nobody in the music channel; queue not resumed');
      return false;
    }
    try {
      const player = await this.ensure(guild, channel.id, snapshot.textChannelId);
      player.restore(snapshot);
    } catch (error) {
      this.ctx.logger.warn({ err: error, guildId }, 'could not resume music');
      return false;
    }
    this.ctx.logger.info(
      { guildId, queued: snapshot.queue.length, positionMs: snapshot.positionMs },
      'music resumed after restart',
    );
    return true;
  }

  forget(player: GuildPlayer): void {
    if (this.players.get(player.guildId) === player) this.players.delete(player.guildId);
  }

  /** Shutdown: save where each player is, then stop them quietly (voice leaves right after). */
  destroyAll(): void {
    for (const player of [...this.players.values()]) {
      this.save(player);
      player.destroy('shutdown');
    }
  }
}

const services = new WeakMap<ModuleContext, MusicService>();

/** The context's music service; `create` lets tests supply fake programs. */
export function musicFor(
  ctx: ModuleContext,
  create: () => MusicService = () => new MusicService(ctx),
): MusicService {
  let service = services.get(ctx);
  if (!service) {
    service = create();
    services.set(ctx, service);
  }
  return service;
}
