import { infoEmbed, selfRef, warningEmbed, type ModuleContext } from '#core';
import {
  AudioPlayerStatus,
  createAudioPlayer,
  createAudioResource,
  NoSubscriberBehavior,
  StreamType,
  VoiceConnectionStatus,
  type AudioPlayer,
  type AudioPlayerState,
  type AudioResource,
  type PlayerSubscription,
  type VoiceConnection,
  type VoiceConnectionState,
} from '@discordjs/voice';
import { PermissionFlagsBits, type BaseMessageOptions, type Message } from 'discord.js';
import { openAudio, type AudioProcess, type Spawner } from './ffmpeg.js';
import { TrackQueue, type AdvanceReason, type Limits } from './queue.js';
import { MusicRepository } from './repository.js';
import type { PlayerSnapshot } from './repository.js';
import type { LoopMode, QueueItem, Stream, Track } from './track.js';
import { nowPlayingEmbed, playerButtons, trackLink, type PlayerView } from './views.js';
import { VoteBox } from './vote.js';
import { YtDlpError, type YtDlp } from './ytdlp.js';

export const playerTiming = {
  /** After the queue ends, wait this long for a new song before going home or leaving. */
  idleMs: 120_000,
  /** Stop when nobody is left in the voice channel for this long. */
  aloneMs: 120_000,
  /** A longer pause restarts the stream on resume, since the old connection may be gone. */
  longPauseMs: 60_000,
  /** Stream links are reused up to this age (YouTube's expire after about 6 hours). */
  streamFreshMs: 30 * 60_000,
  /** A track that stops this much before its end was cut off; it is resumed once. */
  earlyEndMs: 10_000,
};

/** What a player needs from the music service. */
export interface PlayerHost {
  readonly ctx: ModuleContext;
  readonly ytdlp: YtDlp;
  readonly programs: { ffmpeg: string; ytdlp: string };
  readonly spawn: Spawner;
  readonly limits: Limits;
  readonly now: () => number;
  /** The music is over: leave the player and go home (24/7) or leave voice. */
  release(guildId: string): void;
  /** The player is gone; drop it from the service. */
  forget(player: GuildPlayer): void;
  /** The queue or the playing track changed: save it for a restart. */
  save(player: GuildPlayer): void;
  /** Nothing to pick up after a restart any more. */
  clear(guildId: string): void;
}

export type EndReason = 'released' | 'disconnected' | 'shutdown';

const LOOP_ORDER: readonly LoopMode[] = ['off', 'track', 'queue'];

/** Why a track cannot be played, in words for users. */
export function failureText(error: unknown): string {
  if (error instanceof YtDlpError) {
    switch (error.kind) {
      case 'blocked':
        return 'YouTube sedang meminta login';
      case 'unavailable':
        return 'lagu tidak tersedia';
      case 'missing':
        return 'yt-dlp belum terpasang';
      case 'failed':
        return 'gagal mengambil audio';
    }
  }
  return error instanceof Error ? 'gagal mengambil audio' : String(error);
}

/**
 * Plays one guild's queue: yt-dlp finds the audio link, ffmpeg turns it into
 * Ogg/Opus, and an AudioPlayer sends it to the voice connection.
 */
export class GuildPlayer {
  readonly queue = new TrackQueue();
  readonly audio: AudioPlayer;
  /** Skip/stop votes for the playing track (`skipRule: 'dj-vote'`). */
  readonly votes = new VoteBox();
  textChannelId: string | null = null;
  volume: number;

  private resource: AudioResource<QueueItem> | null = null;
  /** ffmpeg, and yt-dlp feeding it, for the current track. */
  private processes: AudioProcess[] = [];
  private readonly killed = new WeakSet<AudioProcess>();
  /** Where the current ffmpeg run started in the track. */
  private offsetMs = 0;
  /** Bumped whenever playback changes, so slow lookups that are no longer wanted are dropped. */
  private generation = 0;
  private pausedAt: number | null = null;
  private restartOnResume = false;
  private retried = false;
  private idleTimer: NodeJS.Timeout | null = null;
  private aloneTimer: NodeJS.Timeout | null = null;
  private nowPlaying: Message | null = null;
  private connection: VoiceConnection | null = null;
  private subscription: PlayerSubscription | null = null;
  private destroyed = false;
  private readonly prefetching = new WeakSet<QueueItem>();

  private readonly onConnectionState = (
    _before: VoiceConnectionState,
    after: VoiceConnectionState,
  ) => {
    if (after.status === VoiceConnectionStatus.Destroyed) this.destroy('disconnected');
  };

  constructor(
    private readonly host: PlayerHost,
    readonly guildId: string,
    volume: number,
  ) {
    this.volume = volume;
    this.audio = createAudioPlayer({ behaviors: { noSubscriber: NoSubscriberBehavior.Pause } });
    this.audio.on(AudioPlayerStatus.Idle, (before: AudioPlayerState) => {
      void this.onIdle(before);
    });
    this.audio.on('error', (error) => {
      this.log.warn({ err: error, guildId }, 'audio player error');
    });
  }

  private get log() {
    return this.host.ctx.logger;
  }

  /** A track is loaded or playing (paused counts). */
  get isPlaying(): boolean {
    return this.queue.current !== null;
  }

  get paused(): boolean {
    return this.pausedAt !== null;
  }

  get isDestroyed(): boolean {
    return this.destroyed;
  }

  positionMs(): number {
    return this.offsetMs + (this.resource?.playbackDuration ?? 0);
  }

  view(): PlayerView {
    return {
      current: this.queue.current,
      upcoming: this.queue.items,
      loop: this.queue.loop,
      volume: this.volume,
      paused: this.paused,
      positionMs: this.positionMs(),
    };
  }

  attach(connection: VoiceConnection): void {
    if (this.connection === connection) return;
    this.detach();
    this.connection = connection;
    this.subscription = connection.subscribe(this.audio) ?? null;
    connection.on('stateChange', this.onConnectionState);
  }

  /** Adds tracks; returns true when the first of them starts right away. */
  enqueue(items: readonly QueueItem[]): boolean {
    this.cancelIdle();
    this.queue.add(items);
    if (this.queue.current) {
      this.host.save(this);
      void this.prefetch();
      return false;
    }
    void this.next('ended');
    return true;
  }

  /** Removes a waiting track (1-based, as in /queue). */
  removeAt(position: number): QueueItem | null {
    const removed = this.queue.remove(position);
    if (removed) {
      this.host.save(this);
      void this.prefetch();
    }
    return removed;
  }

  shuffle(): void {
    this.queue.shuffle();
    this.host.save(this);
    void this.prefetch();
  }

  /** What a restart needs, or null when nothing plays or the bot is not in voice. */
  snapshot(): PlayerSnapshot | null {
    const current = this.queue.current;
    const voiceChannelId = this.host.ctx.client.guilds.cache.get(this.guildId)?.members.me?.voice
      .channelId;
    if (!current || !voiceChannelId) return null;
    const plain = (item: QueueItem) => ({ track: item.track, requesterId: item.requesterId });
    return {
      voiceChannelId,
      textChannelId: this.textChannelId,
      loop: this.queue.loop,
      current: plain(current),
      positionMs: this.positionMs(),
      queue: this.queue.items.map(plain),
    };
  }

  /** Picks the music up where it was before a restart. */
  restore(snapshot: PlayerSnapshot): void {
    this.cancelIdle();
    this.queue.loop = snapshot.loop;
    this.queue.items = snapshot.queue.map((item) => ({ ...item, stream: null }));
    const current: QueueItem = { ...snapshot.current, stream: null };
    this.queue.current = current;
    this.textChannelId = snapshot.textChannelId;
    void this.post({
      embeds: [
        infoEmbed(
          this.host.ctx.botConfig,
          undefined,
          `🔄 ${selfRef(this.host.ctx.botConfig.persona, true)} kembali dan melanjutkan musik dari posisi terakhir.`,
        ),
      ],
    });
    void this.start(current, snapshot.positionMs, true);
  }

  skip(): boolean {
    if (!this.queue.current) return false;
    this.votes.clear();
    this.halt();
    void this.next('skipped');
    return true;
  }

  /** Clears the queue and hands the bot back (home channel or out of voice). */
  stop(): void {
    this.votes.clear();
    this.queue.clear();
    this.halt();
    this.host.release(this.guildId);
  }

  pause(): boolean {
    if (!this.resource || this.paused) return false;
    if (!this.audio.pause(true)) return false;
    this.pausedAt = this.host.now();
    return true;
  }

  resume(): boolean {
    if (this.pausedAt === null) return false;
    const restart =
      this.restartOnResume || this.host.now() - this.pausedAt > playerTiming.longPauseMs;
    const current = this.queue.current;
    if (restart && current) {
      void this.start(current, this.positionMs(), false);
    } else {
      this.pausedAt = null;
      this.audio.unpause();
    }
    return true;
  }

  /** New volume in percent; heard within a moment (ffmpeg restarts at the same spot). */
  setVolume(volume: number): void {
    this.volume = volume;
    const current = this.queue.current;
    if (!current || !this.resource) return;
    if (this.paused) this.restartOnResume = true;
    else void this.start(current, this.positionMs(), false);
  }

  setLoop(mode: LoopMode): void {
    this.queue.loop = mode;
    this.host.save(this);
    void this.prefetch();
  }

  cycleLoop(): LoopMode {
    const index = LOOP_ORDER.indexOf(this.queue.loop);
    const mode = LOOP_ORDER[(index + 1) % LOOP_ORDER.length] ?? 'off';
    this.setLoop(mode);
    return mode;
  }

  /** Nobody (or somebody again) is listening in the bot's channel. */
  setAlone(alone: boolean): void {
    if (!alone || !this.isPlaying) {
      if (this.aloneTimer) clearTimeout(this.aloneTimer);
      this.aloneTimer = null;
      return;
    }
    if (this.aloneTimer) return;
    this.aloneTimer = setTimeout(() => {
      this.aloneTimer = null;
      if (this.destroyed || !this.isPlaying) return;
      void this.post({
        embeds: [
          infoEmbed(
            this.host.ctx.botConfig,
            undefined,
            '⏹️ Tidak ada yang mendengarkan lagi, jadi musik dihentikan.',
          ),
        ],
      });
      this.stop();
    }, playerTiming.aloneMs);
    this.aloneTimer.unref();
  }

  /** Redraws the "now playing" message after pause, loop or volume changes. */
  async refresh(): Promise<void> {
    const message = this.nowPlaying;
    if (!message || !this.queue.current) return;
    const view = this.view();
    await message
      .edit({
        embeds: [nowPlayingEmbed(this.host.ctx.botConfig, view, false)],
        components: [playerButtons(view)],
      })
      .catch(() => undefined);
  }

  /** Ends the player. `released`/`shutdown` are quiet; `disconnected` tells the channel. */
  destroy(reason: EndReason): void {
    if (this.destroyed) return;
    this.destroyed = true;
    this.queue.clear();
    this.halt();
    this.cancelIdle();
    this.setAlone(false);
    this.detach();
    this.audio.removeAllListeners();
    if (reason === 'disconnected') {
      this.host.clear(this.guildId);
      void this.post({
        embeds: [
          infoEmbed(
            this.host.ctx.botConfig,
            undefined,
            `⏹️ Musik berhenti karena ${selfRef(this.host.ctx.botConfig.persona)} keluar dari voice channel.`,
          ),
        ],
      });
    }
    void this.clearButtons();
    this.host.forget(this);
  }

  private async next(reason: AdvanceReason): Promise<void> {
    if (this.destroyed) return;
    this.cancelIdle();
    const previous = this.queue.current;
    const item = this.queue.advance(reason);
    if (!item) {
      this.finished();
      return;
    }
    this.retried = false;
    await this.start(item, 0, item !== previous);
  }

  private async start(item: QueueItem, startMs: number, announce: boolean): Promise<void> {
    const generation = ++this.generation;
    this.resource = null;
    this.killProcess();
    this.pausedAt = null;
    this.restartOnResume = false;

    let stream = this.fresh(item.stream) ? item.stream : null;
    if (!stream) {
      try {
        const found = await this.host.ytdlp.stream(item.track);
        if (generation !== this.generation || this.destroyed) return;
        item.track = found.track;
        stream = found.stream;
      } catch (error) {
        if (generation !== this.generation || this.destroyed) return;
        this.trackFailed(item, error);
        return;
      }
    }
    const problem = this.unplayable(item.track);
    if (problem) {
      this.trackFailed(item, problem);
      return;
    }
    item.stream = stream;

    const run = openAudio(this.host.spawn, this.host.programs, stream, {
      startMs,
      volume: this.volume,
    });
    this.watchProcess(run.ffmpeg, 'ffmpeg');
    if (run.downloader) this.watchProcess(run.downloader, 'yt-dlp');
    this.processes = run.downloader ? [run.downloader, run.ffmpeg] : [run.ffmpeg];
    const resource = createAudioResource(run.output, {
      inputType: StreamType.OggOpus,
      metadata: item,
    });
    this.resource = resource;
    this.offsetMs = startMs;
    this.audio.play(resource);
    this.host.save(this);
    if (announce) {
      this.log.info(
        { guildId: this.guildId, source: item.track.source, title: item.track.title },
        'playing',
      );
      void this.announce();
    }
    void this.prefetch();
  }

  /** The audio ran out: next track, or resume once if it was cut off early. */
  private async onIdle(before: AudioPlayerState): Promise<void> {
    if (before.status === AudioPlayerStatus.Idle) return;
    const ended = before.resource;
    if (!this.resource || ended !== this.resource || this.destroyed) return;
    this.resource = null;
    const item = this.queue.current;
    if (!item) return;
    const played = this.offsetMs + ended.playbackDuration;
    const duration = item.track.durationMs;
    const early =
      duration !== null
        ? played < duration - playerTiming.earlyEndMs
        : ended.playbackDuration < 1_000;
    if (!early) {
      await this.next('ended');
      return;
    }
    if (!this.retried) {
      this.retried = true;
      item.stream = null;
      this.log.info({ guildId: this.guildId, playedMs: played }, 'track cut off; resuming');
      await this.start(item, played, false);
      return;
    }
    this.trackFailed(item, 'pemutaran terputus');
  }

  private trackFailed(item: QueueItem, reason: unknown): void {
    const text = typeof reason === 'string' ? reason : failureText(reason);
    this.log.warn(
      {
        guildId: this.guildId,
        url: item.track.url,
        err: reason instanceof Error ? reason.message : reason,
      },
      'track failed',
    );
    if (reason instanceof YtDlpError && reason.kind === 'blocked') {
      this.log.warn(
        'YouTube asks yt-dlp to sign in: update yt-dlp, then see SPEC §10 (PO token, spare-account cookies)',
      );
    }
    if (reason instanceof YtDlpError && reason.kind === 'missing') {
      void this.post({
        embeds: [warningEmbed('Musik belum bisa diputar: yt-dlp belum terpasang.')],
      });
      this.stop();
      return;
    }
    void this.post({
      embeds: [warningEmbed(`${trackLink(item.track)} tidak bisa diputar (${text}), dilewati.`)],
    });
    void this.next('failed');
  }

  private unplayable(track: Track): string | null {
    if (track.live) return 'siaran live belum didukung';
    if (track.durationMs !== null && track.durationMs > this.host.limits.maxTrackMs) {
      return `lebih dari ${Math.round(this.host.limits.maxTrackMs / 60_000)} menit`;
    }
    return null;
  }

  private finished(): void {
    this.host.clear(this.guildId);
    void this.clearButtons();
    const state = new MusicRepository(this.host.ctx.db).get(this.guildId);
    const here = this.host.ctx.client.guilds.cache.get(this.guildId)?.members.me?.voice.channelId;
    const me = selfRef(this.host.ctx.botConfig.persona, true);
    const after = !state?.is247
      ? ` ${me} keluar dari voice bila tidak ada lagu baru dalam 2 menit.`
      : state.homeChannelId !== here
        ? ` ${me} kembali ke channel 24 jam bila tidak ada lagu baru dalam 2 menit.`
        : '';
    void this.post({
      embeds: [infoEmbed(this.host.ctx.botConfig, undefined, `✅ Antrean selesai.${after}`)],
    });
    this.idleTimer = setTimeout(() => {
      this.idleTimer = null;
      if (!this.destroyed && !this.isPlaying) this.host.release(this.guildId);
    }, playerTiming.idleMs);
    this.idleTimer.unref();
  }

  private async prefetch(): Promise<void> {
    const next = this.queue.peekNext();
    if (!next || this.fresh(next.stream) || this.prefetching.has(next)) return;
    this.prefetching.add(next);
    try {
      const found = await this.host.ytdlp.stream(next.track);
      next.track = found.track;
      next.stream = found.stream;
    } catch (error) {
      // It is tried again when its turn comes, and reported then.
      this.log.debug({ err: error, url: next.track.url }, 'prefetch failed');
    } finally {
      this.prefetching.delete(next);
    }
  }

  private fresh(stream: Stream | null): stream is Stream {
    return stream !== null && this.host.now() - stream.resolvedAt < playerTiming.streamFreshMs;
  }

  /** Stops the current audio without moving on. */
  private halt(): void {
    this.generation += 1;
    this.resource = null;
    this.pausedAt = null;
    this.killProcess();
    this.audio.stop(true);
  }

  private watchProcess(process: AudioProcess, program: 'ffmpeg' | 'yt-dlp'): void {
    let stderr = '';
    process.stderr.on('data', (chunk: Buffer) => {
      stderr = (stderr + chunk.toString()).slice(-2_000);
    });
    process.on('error', (error: NodeJS.ErrnoException) => {
      if (error.code === 'ENOENT') {
        this.log.error({ program }, `${program} not found; music cannot play`);
        void this.post({
          embeds: [warningEmbed(`Musik belum bisa diputar: ${program} belum terpasang.`)],
        });
        if (!this.destroyed) this.stop();
        return;
      }
      this.log.warn({ err: error, program }, 'music process error');
    });
    process.on('close', (code: number | null) => {
      this.processes = this.processes.filter((p) => p !== process);
      if (code && !this.killed.has(process)) {
        this.log.warn(
          { guildId: this.guildId, program, code, stderr: stderr.trim().slice(-500) },
          'music process stopped with an error',
        );
      }
    });
  }

  private killProcess(): void {
    for (const process of this.processes) {
      this.killed.add(process);
      process.kill('SIGKILL');
    }
    this.processes = [];
  }

  private detach(): void {
    this.connection?.off('stateChange', this.onConnectionState);
    this.subscription?.unsubscribe();
    this.connection = null;
    this.subscription = null;
  }

  private cancelIdle(): void {
    if (this.idleTimer) clearTimeout(this.idleTimer);
    this.idleTimer = null;
  }

  private async announce(): Promise<void> {
    await this.clearButtons();
    const view = this.view();
    this.nowPlaying = await this.post({
      embeds: [nowPlayingEmbed(this.host.ctx.botConfig, view, false)],
      components: [playerButtons(view)],
    });
  }

  private async clearButtons(): Promise<void> {
    const message = this.nowPlaying;
    this.nowPlaying = null;
    await message?.edit({ components: [] }).catch(() => undefined);
  }

  /** Posts in the channel where /play was last used, when the bot may write there. */
  private async post(payload: BaseMessageOptions): Promise<Message | null> {
    if (!this.textChannelId) return null;
    const guild = this.host.ctx.client.guilds.cache.get(this.guildId);
    const channel = guild?.channels.cache.get(this.textChannelId);
    const me = guild?.members.me;
    if (!channel?.isTextBased() || !me) return null;
    const allowed = channel
      .permissionsFor(me)
      .has([
        PermissionFlagsBits.ViewChannel,
        PermissionFlagsBits.SendMessages,
        PermissionFlagsBits.EmbedLinks,
      ]);
    if (!allowed) return null;
    try {
      return await channel.send({ ...payload, allowedMentions: { parse: [] } });
    } catch (error) {
      this.log.debug({ err: error, channelId: channel.id }, 'music message not sent');
      return null;
    }
  }
}
