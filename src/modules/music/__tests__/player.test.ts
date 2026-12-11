import { createTestModuleContext, TEST_GUILD_ID } from '#core/testing';
import { EventEmitter } from 'node:events';
import { PassThrough } from 'node:stream';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { QueueItem as Item } from '../track.js';

interface FakeResource {
  playbackDuration: number;
  metadata: unknown;
}

const fakes = vi.hoisted(() => {
  class FakeAudioPlayer {
    state: { status: string; resource?: unknown } = { status: 'idle' };
    private handlers = new Map<string, ((...args: unknown[]) => void)[]>();
    on(event: string, handler: (...args: unknown[]) => void) {
      this.handlers.set(event, [...(this.handlers.get(event) ?? []), handler]);
      return this;
    }
    removeAllListeners() {
      this.handlers.clear();
      return this;
    }
    emit(event: string, ...args: unknown[]) {
      for (const handler of this.handlers.get(event) ?? []) handler(...args);
    }
    play(resource: unknown) {
      this.state = { status: 'playing', resource };
    }
    pause() {
      if (this.state.status !== 'playing') return false;
      this.state = { ...this.state, status: 'paused' };
      return true;
    }
    unpause() {
      this.state = { ...this.state, status: 'playing' };
      return true;
    }
    stop() {
      return this.end();
    }
    /** The resource ran out (or was stopped). */
    end() {
      const before = this.state;
      if (before.status === 'idle') return false;
      this.state = { status: 'idle' };
      this.emit('idle', before, this.state);
      return true;
    }
  }
  return { players: [] as FakeAudioPlayer[], FakeAudioPlayer };
});

vi.mock('@discordjs/voice', () => ({
  AudioPlayerStatus: { Idle: 'idle', Playing: 'playing', Paused: 'paused' },
  NoSubscriberBehavior: { Pause: 'pause' },
  StreamType: { OggOpus: 'ogg/opus' },
  VoiceConnectionStatus: {
    Ready: 'ready',
    Signalling: 'signalling',
    Connecting: 'connecting',
    Disconnected: 'disconnected',
    Destroyed: 'destroyed',
  },
  createAudioPlayer: () => {
    const player = new fakes.FakeAudioPlayer();
    fakes.players.push(player);
    return player;
  },
  createAudioResource: (_stream: unknown, options: { metadata: unknown }) => ({
    playbackDuration: 0,
    metadata: options.metadata,
  }),
  joinVoiceChannel: vi.fn(),
  entersState: vi.fn(),
  getVoiceConnection: vi.fn(),
  getVoiceConnections: () => new Map(),
}));

const { GuildPlayer, playerTiming } = await import('../player.js');
const { default: module } = await import('../index.js');
const { MusicRepository } = await import('../repository.js');
const { YtDlp } = await import('../ytdlp.js');

const TEXT = '960000000000000001';
const HOME = '960000000000000002';
const HERE = '960000000000000003';

function fakeProcess(bin: string, args: readonly string[]) {
  const stdin = new PassThrough();
  const written: string[] = [];
  stdin.on('data', (chunk: Buffer) => written.push(chunk.toString()));
  const proc = Object.assign(new EventEmitter(), {
    bin,
    args,
    stdin,
    written,
    stdout: new PassThrough(),
    stderr: new PassThrough(),
    kill: vi.fn(() => true),
  });
  return proc;
}

const settle = async () => {
  for (let i = 0; i < 30; i++) await Promise.resolve();
};

function item(id: string, over: Partial<Item> = {}, durationMs: number | null = 200_000): Item {
  return {
    track: {
      title: `Song ${id}`,
      url: `https://www.youtube.com/watch?v=${id}`,
      source: 'youtube',
      durationMs,
      author: null,
      thumbnail: null,
      live: false,
    },
    requesterId: 'u1',
    stream: { url: `https://cdn/${id}`, headers: {}, info: null, resolvedAt: 0 },
    ...over,
  };
}

function setup() {
  let now = 0;
  const sent: { embeds?: { data: { description?: string } }[]; edit: ReturnType<typeof vi.fn> }[] =
    [];
  const textChannel = {
    id: TEXT,
    isTextBased: () => true,
    permissionsFor: () => ({ has: () => true }),
    send: vi.fn((payload: { embeds?: { data: { description?: string } }[] }) => {
      const message = { ...payload, edit: vi.fn(() => Promise.resolve()) };
      sent.push(message);
      return Promise.resolve(message);
    }),
  };
  const guild = {
    id: TEST_GUILD_ID,
    channels: { cache: new Map([[TEXT, textChannel]]) },
    members: { me: { voice: { channelId: HERE } } },
  };
  const ctx = createTestModuleContext(module);
  (ctx as { client: unknown }).client = { guilds: { cache: new Map([[TEST_GUILD_ID, guild]]) } };

  const lookups: string[] = [];
  const results = new Map<string, string>();
  const runner = (_bin: string, args: readonly string[]) => {
    const target = args.at(-1) ?? '';
    lookups.push(target);
    const out = results.get(target);
    return out === undefined
      ? Promise.reject(Object.assign(new Error('x'), { stderr: 'ERROR: Video unavailable' }))
      : Promise.resolve({ stdout: out, stderr: '' });
  };
  const spawned: ReturnType<typeof fakeProcess>[] = [];
  const host = {
    ctx,
    ytdlp: new YtDlp('yt-dlp', ctx.logger, runner, () => now),
    programs: { ffmpeg: 'ffmpeg', ytdlp: 'yt-dlp' },
    spawn: vi.fn((bin: string, args: readonly string[]) => {
      const proc = fakeProcess(bin, args);
      spawned.push(proc);
      return proc as never;
    }),
    limits: { maxQueue: 100, maxPerUser: 20, maxTrackMs: 3 * 3_600_000 },
    now: () => now,
    release: vi.fn(),
    forget: vi.fn(),
    save: vi.fn(),
    clear: vi.fn(),
  };
  const player = new GuildPlayer(host, TEST_GUILD_ID, 80);
  player.textChannelId = TEXT;
  const audio = fakes.players.at(-1)!;
  const resource = () => audio.state.resource as FakeResource | undefined;
  const texts = () => sent.map((m) => m.embeds?.[0]?.data.description ?? '');
  const answer = (id: string, durationSec = 200) =>
    results.set(
      `https://www.youtube.com/watch?v=${id}`,
      JSON.stringify({
        title: `Fresh ${id}`,
        duration: durationSec,
        webpage_url: `https://www.youtube.com/watch?v=${id}`,
        url: `https://cdn/fresh-${id}`,
        protocol: 'm3u8_native',
      }),
    );
  return {
    ctx,
    guild,
    player,
    audio,
    host,
    spawned,
    lookups,
    answer,
    resource,
    texts,
    sent,
    setNow: (value: number) => (now = value),
  };
}

beforeEach(() => {
  fakes.players.length = 0;
});

afterEach(() => {
  vi.useRealTimers();
});

describe('GuildPlayer', () => {
  it('starts the first track at once with the stream from the search', async () => {
    const s = setup();
    expect(s.player.enqueue([item('a')])).toBe(true);
    await settle();
    expect(s.lookups).toEqual([]);
    expect(s.spawned).toHaveLength(1);
    expect(s.spawned[0]!.args).toContain('https://cdn/a');
    expect(s.spawned[0]!.args).toContain('volume=0.80');
    expect(s.audio.state.status).toBe('playing');
    expect(s.sent[0]?.embeds).toBeDefined();
    expect((s.sent[0] as { components?: unknown[] }).components).toHaveLength(1);
  });

  it('lets yt-dlp download YouTube audio into ffmpeg, and stops both on skip', async () => {
    const s = setup();
    const info = '{"id":"a"}';
    s.player.enqueue([
      item('a', { stream: { url: 'https://cdn/a', headers: {}, info, resolvedAt: 0 } }),
      item('b'),
    ]);
    await settle();
    const [ffmpeg, downloader] = s.spawned;
    expect(ffmpeg!.bin).toBe('ffmpeg');
    expect(ffmpeg!.args.slice(ffmpeg!.args.indexOf('-i'), ffmpeg!.args.indexOf('-i') + 2)).toEqual([
      '-i',
      'pipe:0',
    ]);
    expect(downloader!.bin).toBe('yt-dlp');
    expect(downloader!.args).toEqual(expect.arrayContaining(['--load-info-json', '-', '-o', '-']));
    expect(downloader!.written.join('')).toBe(info);
    s.player.skip();
    await settle();
    expect(ffmpeg!.kill).toHaveBeenCalledWith('SIGKILL');
    expect(downloader!.kill).toHaveBeenCalledWith('SIGKILL');
  });

  it('prepares the next track while the current one plays', async () => {
    const s = setup();
    s.answer('b');
    s.player.enqueue([item('a'), item('b', { stream: null })]);
    await settle();
    expect(s.lookups).toEqual(['https://www.youtube.com/watch?v=b']);
    expect(s.player.queue.items[0]?.stream?.url).toBe('https://cdn/fresh-b');
  });

  it('moves to the next track when one ends, and removes the old buttons', async () => {
    const s = setup();
    s.player.enqueue([item('a'), item('b')]);
    await settle();
    s.resource()!.playbackDuration = 200_000;
    s.audio.end();
    await settle();
    expect(s.player.queue.current?.track.title).toBe('Song b');
    expect(s.sent[0]!.edit).toHaveBeenCalledWith({ components: [] });
    expect(s.spawned).toHaveLength(2);
  });

  it('skips: kills ffmpeg and plays the next track', async () => {
    const s = setup();
    s.player.enqueue([item('a'), item('b')]);
    await settle();
    expect(s.player.skip()).toBe(true);
    await settle();
    expect(s.spawned[0]!.kill).toHaveBeenCalledWith('SIGKILL');
    expect(s.player.queue.current?.track.title).toBe('Song b');
  });

  it('repeats a track that ended when looping one track', async () => {
    const s = setup();
    s.player.enqueue([item('a'), item('b')]);
    await settle();
    s.player.setLoop('track');
    s.resource()!.playbackDuration = 200_000;
    s.audio.end();
    await settle();
    expect(s.player.queue.current?.track.title).toBe('Song a');
    expect(s.sent).toHaveLength(1);
  });

  it('resumes once from where a cut-off track stopped, with a fresh link', async () => {
    const s = setup();
    s.answer('a');
    s.player.enqueue([item('a')]);
    await settle();
    s.resource()!.playbackDuration = 60_000;
    s.audio.end();
    await settle();
    expect(s.spawned).toHaveLength(2);
    const args = s.spawned[1]!.args;
    expect(args[args.indexOf('-ss') + 1]).toBe('60.000');
    expect(args).toContain('https://cdn/fresh-a');
    expect(s.sent).toHaveLength(1);

    s.resource()!.playbackDuration = 1_000;
    s.audio.end();
    await settle();
    expect(s.texts().some((t) => t.includes('pemutaran terputus'))).toBe(true);
  });

  it('skips a track that cannot be found and says so', async () => {
    const s = setup();
    s.player.enqueue([item('gone', { stream: null }), item('b')]);
    await settle();
    expect(s.texts()[0]).toContain('tidak bisa diputar (lagu tidak tersedia)');
    expect(s.player.queue.current?.track.title).toBe('Song b');
  });

  it('refuses a playlist entry that turns out to be too long', async () => {
    const s = setup();
    s.answer('long', 4 * 3600);
    s.player.enqueue([item('long', { stream: null }, null)]);
    await settle();
    expect(s.texts()[0]).toContain('lebih dari 180 menit');
  });

  it('after the queue ends, waits two minutes and then hands the bot back', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    const s = setup();
    s.player.enqueue([item('a')]);
    await settle();
    s.resource()!.playbackDuration = 200_000;
    s.audio.end();
    await settle();
    expect(s.texts().at(-1)).toContain('Antrean selesai. Saya keluar dari voice');
    vi.advanceTimersByTime(playerTiming.idleMs - 1);
    expect(s.host.release).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1);
    expect(s.host.release).toHaveBeenCalledWith(TEST_GUILD_ID);
  });

  it('a new song during the wait cancels going home', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    const s = setup();
    s.player.enqueue([item('a')]);
    await settle();
    s.audio.end();
    await settle();
    s.player.enqueue([item('b')]);
    await settle();
    vi.advanceTimersByTime(playerTiming.idleMs);
    expect(s.host.release).not.toHaveBeenCalled();
    expect(s.player.queue.current?.track.title).toBe('Song b');
  });

  it('says it will go back to the 24/7 channel when that is elsewhere', async () => {
    const s = setup();
    new MusicRepository(s.ctx.db).stay(TEST_GUILD_ID, HOME, null, 0);
    s.player.enqueue([item('a')]);
    await settle();
    s.audio.end();
    await settle();
    expect(s.texts().at(-1)).toContain('kembali ke channel 24 jam');
  });

  it('stop clears everything and hands the bot back at once', async () => {
    const s = setup();
    s.player.enqueue([item('a'), item('b')]);
    await settle();
    s.player.stop();
    expect(s.player.queue.size).toBe(0);
    expect(s.spawned[0]!.kill).toHaveBeenCalled();
    expect(s.host.release).toHaveBeenCalledWith(TEST_GUILD_ID);
  });

  it('a new volume restarts ffmpeg at the same spot', async () => {
    const s = setup();
    s.player.enqueue([item('a')]);
    await settle();
    s.resource()!.playbackDuration = 30_000;
    s.player.setVolume(120);
    await settle();
    const args = s.spawned[1]!.args;
    expect(args[args.indexOf('-ss') + 1]).toBe('30.000');
    expect(args).toContain('volume=1.20');
    expect(s.player.queue.current?.track.title).toBe('Song a');
  });

  it('pauses, and restarts the stream after a long pause', async () => {
    const s = setup();
    s.player.enqueue([item('a')]);
    await settle();
    s.resource()!.playbackDuration = 10_000;
    expect(s.player.pause()).toBe(true);
    expect(s.player.paused).toBe(true);
    expect(s.player.pause()).toBe(false);
    s.setNow(playerTiming.longPauseMs + 1);
    expect(s.player.resume()).toBe(true);
    await settle();
    expect(s.player.paused).toBe(false);
    expect(s.spawned).toHaveLength(2);
  });

  it('a short pause just continues', async () => {
    const s = setup();
    s.player.enqueue([item('a')]);
    await settle();
    s.player.pause();
    s.setNow(5_000);
    s.player.resume();
    expect(s.audio.state.status).toBe('playing');
    expect(s.spawned).toHaveLength(1);
  });

  it('stops when nobody has been listening for two minutes', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    const s = setup();
    s.player.enqueue([item('a')]);
    await settle();
    s.player.setAlone(true);
    vi.advanceTimersByTime(playerTiming.aloneMs - 1);
    s.player.setAlone(false);
    s.player.setAlone(true);
    vi.advanceTimersByTime(playerTiming.aloneMs - 1);
    expect(s.host.release).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1);
    expect(s.host.release).toHaveBeenCalled();
    expect(s.texts().some((t) => t.includes('Tidak ada yang mendengarkan'))).toBe(true);
  });

  it('saves on every change and clears when the queue is done', async () => {
    const s = setup();
    s.player.enqueue([item('a'), item('b')]);
    await settle();
    const saves = s.host.save.mock.calls.length;
    expect(saves).toBeGreaterThan(0);
    s.player.enqueue([item('c')]);
    s.player.shuffle();
    s.player.removeAt(1);
    s.player.setLoop('queue');
    expect(s.host.save.mock.calls.length).toBe(saves + 4);
    s.player.setLoop('off');
    s.player.skip();
    await settle();
    s.audio.end();
    await settle();
    expect(s.host.clear).toHaveBeenCalledWith(TEST_GUILD_ID);
  });

  it('takes a snapshot with the position and the waiting tracks', async () => {
    const s = setup();
    s.player.enqueue([item('a'), item('b')]);
    await settle();
    s.player.setLoop('queue');
    s.resource()!.playbackDuration = 42_000;
    expect(s.player.snapshot()).toEqual({
      voiceChannelId: HERE,
      textChannelId: TEXT,
      loop: 'queue',
      current: { track: item('a').track, requesterId: 'u1' },
      positionMs: 42_000,
      queue: [{ track: item('b').track, requesterId: 'u1' }],
    });
  });

  it('restores: continues the track from the saved spot with a fresh link', async () => {
    const s = setup();
    s.answer('a');
    s.player.restore({
      voiceChannelId: HERE,
      textChannelId: TEXT,
      loop: 'track',
      current: { track: item('a').track, requesterId: 'u2' },
      positionMs: 75_000,
      queue: [{ track: item('b').track, requesterId: 'u1' }],
    });
    await settle();
    expect(s.lookups[0]).toBe('https://www.youtube.com/watch?v=a');
    const args = s.spawned[0]!.args;
    expect(args[args.indexOf('-ss') + 1]).toBe('75.000');
    expect(s.player.queue.loop).toBe('track');
    expect(s.player.queue.items.map((i) => i.track.title)).toEqual(['Song b']);
    expect(s.texts()[0]).toContain('melanjutkan musik');
    expect((s.sent[1] as { components?: unknown[] }).components).toHaveLength(1);
  });

  it('a lost connection clears the saved music', async () => {
    const s = setup();
    s.player.enqueue([item('a')]);
    await settle();
    s.player.destroy('disconnected');
    expect(s.host.clear).toHaveBeenCalledWith(TEST_GUILD_ID);
    s.host.clear.mockClear();
    const t = setup();
    t.player.destroy('shutdown');
    expect(t.host.clear).not.toHaveBeenCalled();
  });

  it('cycles the loop mode', () => {
    const s = setup();
    expect([s.player.cycleLoop(), s.player.cycleLoop(), s.player.cycleLoop()]).toEqual([
      'track',
      'queue',
      'off',
    ]);
  });

  it('ends when its voice connection is destroyed, and tells the channel', async () => {
    const s = setup();
    const listeners = new Map<string, (...a: unknown[]) => void>();
    const unsubscribe = vi.fn();
    s.player.attach({
      subscribe: () => ({ unsubscribe }),
      on: (event: string, handler: (...a: unknown[]) => void) => listeners.set(event, handler),
      off: (event: string) => listeners.delete(event),
    } as never);
    s.player.enqueue([item('a')]);
    await settle();
    listeners.get('stateChange')?.({ status: 'ready' }, { status: 'destroyed' });
    await settle();
    expect(s.player.isDestroyed).toBe(true);
    expect(unsubscribe).toHaveBeenCalled();
    expect(s.host.forget).toHaveBeenCalledWith(s.player);
    expect(s.texts().at(-1)).toContain('Musik berhenti karena saya keluar');
  });
});
