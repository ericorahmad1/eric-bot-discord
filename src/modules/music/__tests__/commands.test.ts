import { defineBotConfig, type AccessLevel, type BotConfig, type ModuleContext } from '#core';
import {
  createTestContext,
  createTestModuleContext,
  opt,
  replyText,
  TEST_GUILD_ID,
} from '#core/testing';
import { ChannelType, Collection, type GuildMember } from 'discord.js';
import { EventEmitter } from 'node:events';
import { PassThrough } from 'node:stream';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const HOME = '970000000000000001';
const MUSIC = '970000000000000002';
const TEXT = '970000000000000003';
const BOT = '970000000000000009';
const DJ = '970000000000000010';

const fake = vi.hoisted(() => ({
  /** The channel the fake bot is in, updated by joinVoiceChannel. */
  botChannel: { id: null as string | null },
  connections: new Map<string, { joinConfig: { channelId: string }; state: { status: string } }>(),
}));

vi.mock('@discordjs/voice', () => {
  class Player {
    state: { status: string; resource?: unknown } = { status: 'idle' };
    on() {
      return this;
    }
    removeAllListeners() {
      return this;
    }
    play(resource: unknown) {
      this.state = { status: 'playing', resource };
    }
    pause() {
      return true;
    }
    unpause() {
      return true;
    }
    stop() {
      this.state = { status: 'idle' };
      return true;
    }
  }
  return {
    AudioPlayerStatus: { Idle: 'idle' },
    NoSubscriberBehavior: { Pause: 'pause' },
    StreamType: { OggOpus: 'ogg/opus' },
    VoiceConnectionStatus: {
      Ready: 'ready',
      Signalling: 'signalling',
      Connecting: 'connecting',
      Disconnected: 'disconnected',
      Destroyed: 'destroyed',
    },
    createAudioPlayer: () => new Player(),
    createAudioResource: () => ({ playbackDuration: 0 }),
    joinVoiceChannel: (config: { guildId: string; channelId: string }) => {
      fake.botChannel.id = config.channelId;
      const existing = fake.connections.get(config.guildId);
      if (existing) {
        existing.joinConfig = config;
        return existing;
      }
      const connection = {
        joinConfig: config,
        state: { status: 'ready' },
        on: () => undefined,
        off: () => undefined,
        subscribe: () => ({ unsubscribe: () => undefined }),
        destroy() {
          this.state.status = 'destroyed';
          fake.connections.delete(config.guildId);
          fake.botChannel.id = null;
        },
      };
      fake.connections.set(config.guildId, connection);
      return connection;
    },
    entersState: (connection: unknown) => Promise.resolve(connection),
    getVoiceConnection: (guildId: string) => fake.connections.get(guildId),
    getVoiceConnections: () => fake.connections,
  };
});

const { playCommand } = await import('../commands/play.js');
const { skipCommand, stopCommand, volumeCommand, queueCommand } =
  await import('../commands/controls.js');
const { joinCommand } = await import('../commands/stay.js');
const { events } = await import('../events.js');
const { default: module } = await import('../index.js');
const { MusicRepository } = await import('../repository.js');
const { MusicService, musicFor } = await import('../service.js');

const entry = (id: string, extra: Record<string, unknown> = {}) =>
  JSON.stringify({
    id,
    title: `Song ${id}`,
    duration: 200,
    webpage_url: `https://www.youtube.com/watch?v=${id}`,
    url: `https://cdn/${id}`,
    ...extra,
  });

function voiceChannel(id: string) {
  return {
    id,
    type: ChannelType.GuildVoice,
    joinable: true,
    isVoiceBased: () => true,
    permissionsFor: () => ({ has: () => true }),
    members: new Collection<string, { id: string; user: { bot: boolean } }>(),
  };
}

function world(results: Record<string, string | Error> = {}, botConfig?: BotConfig) {
  const channels = new Map<string, unknown>([
    [HOME, voiceChannel(HOME)],
    [MUSIC, voiceChannel(MUSIC)],
  ]);
  const me = {
    id: BOT,
    voice: {
      get channelId() {
        return fake.botChannel.id;
      },
    },
  };
  const guild = {
    id: TEST_GUILD_ID,
    voiceAdapterCreator: () => ({}),
    channels: { cache: channels },
    members: { me },
  };
  const ctx = createTestModuleContext(module, botConfig ? { botConfig } : {});
  (ctx as { client: unknown }).client = {
    user: { id: BOT },
    guilds: { cache: new Map([[TEST_GUILD_ID, guild]]) },
  };
  const targets: string[] = [];
  musicFor(
    ctx,
    () =>
      new MusicService(ctx, {
        runner: (_bin, args) => {
          const target = args.at(-1) ?? '';
          targets.push(target);
          const result = results[target] ?? '';
          return result instanceof Error
            ? Promise.reject(result)
            : Promise.resolve({ stdout: result, stderr: '' });
        },
        spawn: () =>
          Object.assign(new EventEmitter(), {
            stdin: new PassThrough(),
            stdout: new PassThrough(),
            stderr: new PassThrough(),
            kill: () => true,
          }) as never,
      }),
  );
  const run = async (
    command: { execute: (c: never) => Promise<void> },
    options: Parameters<typeof createTestContext>[0]['options'] = {},
    inVoice: string | null = MUSIC,
    caller: { userId?: string; roles?: string[]; access?: AccessLevel } = {},
  ) => {
    const userId = caller.userId ?? 'human0';
    const test = createTestContext({
      module: ctx,
      options,
      userId,
      guildConfig: { djRoleId: DJ },
      ...(caller.access ? { access: caller.access } : {}),
      overrides: {
        guild: guild as never,
        channel: { id: TEXT } as never,
        member: {
          id: userId,
          displayName: `Member ${userId}`,
          roles: { cache: new Map((caller.roles ?? []).map((role) => [role, {}])) },
          voice: { channel: inVoice ? channels.get(inVoice) : null, channelId: inVoice },
        } as unknown as GuildMember,
      },
    });
    await command.execute(test as never);
    return test;
  };
  const listen = (channelId: string, count = 1) => {
    const channel = channels.get(channelId) as ReturnType<typeof voiceChannel>;
    for (let i = 0; i < count; i++) {
      channel.members.set(`human${i}`, { id: `human${i}`, user: { bot: false } });
    }
  };
  return { ctx, run, targets, listen, repo: new MusicRepository(ctx.db) };
}

const text = (test: Awaited<ReturnType<ReturnType<typeof world>['run']>>) =>
  replyText(test.replies[0]);

const blocked = () =>
  Object.assign(new Error('exit 1'), { stderr: "ERROR: Sign in to confirm you're not a bot" });

beforeEach(() => {
  fake.botChannel.id = null;
  fake.connections.clear();
});

describe('/play', () => {
  it('asks the caller to join a voice channel first', async () => {
    const w = world();
    const test = await w.run(playCommand, { lagu: opt.string('lofi') }, null);
    expect(text(test)).toContain('Masuk ke voice channel dulu');
  });

  it('refuses links from other sites', async () => {
    const w = world();
    const test = await w.run(playCommand, { lagu: opt.string('https://example.com/a.mp3') });
    expect(text(test)).toContain('hanya bisa dari YouTube');
    expect(w.targets).toEqual([]);
  });

  it('joins the caller and plays the YouTube result', async () => {
    const w = world({ 'ytsearch1:lofi': entry('a') });
    const test = await w.run(playCommand, { lagu: opt.string('lofi') });
    expect(text(test)).toContain('Memutar');
    expect(text(test)).toContain('Song a');
    expect(fake.botChannel.id).toBe(MUSIC);
    expect(musicFor(w.ctx).get(TEST_GUILD_ID)?.queue.current?.track.title).toBe('Song a');
  });

  it('falls back to SoundCloud when YouTube finds nothing', async () => {
    const w = world({
      'scsearch1:lagu langka': entry('sc', { webpage_url: 'https://soundcloud.com/a/b' }),
    });
    const test = await w.run(playCommand, { lagu: opt.string('lagu langka') });
    expect(w.targets).toEqual(['ytsearch1:lagu langka', 'scsearch1:lagu langka']);
    expect(text(test)).toContain('Song sc');
  });

  it('uses only the chosen source', async () => {
    const w = world();
    const test = await w.run(playCommand, { lagu: opt.string('sc lofi') });
    expect(w.targets).toEqual(['scsearch1:lofi']);
    expect(text(test)).toContain('Tidak ada hasil');
  });

  it('suggests SoundCloud when YouTube asks to sign in', async () => {
    const w = world({ 'ytsearch1:x': blocked() });
    const test = await w.run(playCommand, { lagu: opt.string('x') });
    expect(text(test)).toContain('meminta login');
    expect(text(test)).toContain('sc');
  });

  it('queues the next song and tells its position', async () => {
    const w = world({ 'ytsearch1:a': entry('a'), 'ytsearch1:b': entry('b') });
    await w.run(playCommand, { lagu: opt.string('a') });
    const test = await w.run(playCommand, { lagu: opt.string('b') });
    expect(text(test)).toContain('posisi **#1**');
  });

  it('adds a playlist and reports what was left out', async () => {
    const url = 'https://www.youtube.com/playlist?list=PL1';
    const flat = (id: string, duration: number) =>
      JSON.stringify({
        _type: 'url',
        id,
        title: id,
        duration,
        url: `https://www.youtube.com/watch?v=${id}`,
      });
    const w = world({ [url]: [flat('a', 100), flat('b', 100), flat('long', 4 * 3600)].join('\n') });
    const test = await w.run(playCommand, { lagu: opt.string(url) });
    expect(text(test)).toContain('**2 lagu** dari playlist');
    expect(text(test)).toContain('lebih dari 180 menit');
  });

  it('will not leave a channel where music is playing', async () => {
    const w = world({ 'ytsearch1:a': entry('a') });
    await w.run(playCommand, { lagu: opt.string('a') });
    const test = await w.run(playCommand, { lagu: opt.string('a') }, HOME);
    expect(text(test)).toContain(`sedang memutar musik di <#${MUSIC}>`);
  });
});

describe('controls', () => {
  it('only listeners in the bot channel may skip', async () => {
    const w = world({ 'ytsearch1:a': entry('a') });
    await w.run(playCommand, { lagu: opt.string('a') });
    const outside = await w.run(skipCommand, {}, HOME);
    expect(text(outside)).toContain(`Masuk ke <#${MUSIC}> dulu`);
    const inside = await w.run(skipCommand, {}, MUSIC);
    expect(text(inside)).toContain('dilewati');
  });

  it('shows the saved volume without music, and saves a new one', async () => {
    const w = world({ 'ytsearch1:a': entry('a') });
    expect(text(await w.run(volumeCommand))).toContain('**80%**');
    await w.run(playCommand, { lagu: opt.string('a') });
    await w.run(volumeCommand, { nilai: opt.integer(50) });
    expect(w.repo.volume(TEST_GUILD_ID)).toBe(50);
  });

  it('says the queue is empty when nothing plays', async () => {
    const w = world();
    expect(text(await w.run(queueCommand))).toContain('Antrean kosong');
  });
});

describe('DJ / vote-skip (skipRule dj-vote)', () => {
  const voteConfig = defineBotConfig({
    id: 'test-bot',
    displayName: 'Test Bot',
    music: { skipRule: 'dj-vote' },
  });

  /** "requester" asks for a then b; `listeners` members sit in the bot's channel. */
  async function playing(listeners: number) {
    const w = world({ 'ytsearch1:a': entry('a'), 'ytsearch1:b': entry('b') }, voteConfig);
    await w.run(playCommand, { lagu: opt.string('a') }, MUSIC, { userId: 'requester' });
    await w.run(playCommand, { lagu: opt.string('b') }, MUSIC, { userId: 'requester' });
    w.listen(MUSIC, listeners);
    const current = () => musicFor(w.ctx).get(TEST_GUILD_ID)?.queue.current?.track.title;
    return { ...w, current };
  }

  it('makes a member vote when more than 2 listen, and skips on a majority', async () => {
    const w = await playing(3);
    const first = await w.run(skipCommand, {}, MUSIC, { userId: 'human1' });
    expect(text(first)).toContain('**1/2** suara');
    expect(w.current()).toBe('Song a');

    const again = await w.run(skipCommand, {}, MUSIC, { userId: 'human1' });
    expect(text(again)).toContain('sudah dihitung');
    expect(again.replies[0]?.ephemeral).toBe(true);

    const second = await w.run(skipCommand, {}, MUSIC, { userId: 'human2' });
    expect(text(second)).toContain('dilewati');
    expect(text(second)).toContain('Vote lolos (2/2)');
    expect(w.current()).toBe('Song b');
  });

  it('lets the DJ role, mods and the requester skip at once', async () => {
    const w = await playing(4);
    expect(text(await w.run(skipCommand, {}, MUSIC, { userId: 'human1', roles: [DJ] }))).toContain(
      'dilewati',
    );
    expect(w.current()).toBe('Song b');

    const v = await playing(4);
    await v.run(skipCommand, {}, MUSIC, { userId: 'human1', access: 'mod' });
    expect(v.current()).toBe('Song b');

    const r = await playing(4);
    await r.run(skipCommand, {}, MUSIC, { userId: 'requester' });
    expect(r.current()).toBe('Song b');
  });

  it('needs no vote with 2 listeners or fewer', async () => {
    const w = await playing(2);
    await w.run(skipCommand, {}, MUSIC, { userId: 'human1' });
    expect(w.current()).toBe('Song b');
  });

  it('counts /stop votes apart from /skip votes, and forgets votes on a new track', async () => {
    const w = await playing(4);
    await w.run(skipCommand, {}, MUSIC, { userId: 'human1' });
    const stop = await w.run(stopCommand, {}, MUSIC, { userId: 'human2' });
    expect(text(stop)).toContain('menghentikan musik: **1/3** suara');

    await w.run(skipCommand, {}, MUSIC, { userId: 'requester' });
    expect(w.current()).toBe('Song b');
    const fresh = await w.run(skipCommand, {}, MUSIC, { userId: 'human2' });
    expect(text(fresh)).toContain('**1/3** suara');
  });

  it('does not count votes of members who left the channel', async () => {
    const w = await playing(3);
    await w.run(skipCommand, {}, MUSIC, { userId: 'human1' });
    const channel = (
      w.ctx.client.guilds.cache.get(TEST_GUILD_ID) as never as {
        channels: { cache: Map<string, ReturnType<typeof voiceChannel>> };
      }
    ).channels.cache.get(MUSIC);
    channel?.members.delete('human1');
    channel?.members.set('human3', { id: 'human3', user: { bot: false } });
    const next = await w.run(skipCommand, {}, MUSIC, { userId: 'human2' });
    expect(text(next)).toContain('**1/2** suara');
    expect(w.current()).toBe('Song a');
  });
});

describe('24/7 and music together', () => {
  const run = (event: string, ctx: ModuleContext, ...args: unknown[]) =>
    (events.find((e) => e.event === event)!.handle as (...a: unknown[]) => Promise<void>)(
      ctx,
      ...args,
    );
  const state = (channelId: string | null) => ({
    id: BOT,
    channelId,
    guild: { id: TEST_GUILD_ID, members: { me: { voice: { channel: null } } } },
  });

  it('moving to the music channel by itself keeps the 24/7 home', async () => {
    const w = world({ 'ytsearch1:a': entry('a') });
    await w.run(joinCommand, {}, HOME);
    await w.run(playCommand, { lagu: opt.string('a') }, MUSIC);
    await run('voiceStateUpdate', w.ctx, state(HOME), state(MUSIC));
    expect(w.repo.get(TEST_GUILD_ID)?.homeChannelId).toBe(HOME);
  });

  it('/join during music elsewhere sets home without moving', async () => {
    const w = world({ 'ytsearch1:a': entry('a') });
    await w.run(playCommand, { lagu: opt.string('a') }, MUSIC);
    const test = await w.run(joinCommand, {}, HOME);
    expect(text(test)).toContain('setelah musik selesai');
    expect(fake.botChannel.id).toBe(MUSIC);
    expect(w.repo.get(TEST_GUILD_ID)).toMatchObject({ is247: true, homeChannelId: HOME });
  });

  it('when music is released the bot goes home if 24/7 is on, or leaves', async () => {
    const w = world({ 'ytsearch1:a': entry('a') });
    await w.run(joinCommand, {}, HOME);
    await w.run(playCommand, { lagu: opt.string('a') }, MUSIC);
    musicFor(w.ctx).release(TEST_GUILD_ID);
    await Promise.resolve();
    await Promise.resolve();
    expect(fake.botChannel.id).toBe(HOME);
    expect(musicFor(w.ctx).get(TEST_GUILD_ID)).toBeUndefined();

    const v = world({ 'ytsearch1:a': entry('a') });
    fake.connections.clear();
    await v.run(playCommand, { lagu: opt.string('a') }, MUSIC);
    musicFor(v.ctx).release(TEST_GUILD_ID);
    expect(fake.connections.size).toBe(0);
  });
});

describe('restore after a restart', () => {
  const ready = (ctx: ModuleContext) =>
    (events.find((e) => e.event === 'clientReady')!.handle as (c: ModuleContext) => Promise<void>)(
      ctx,
    );
  const track = (id: string) => ({
    title: `Song ${id}`,
    url: `https://www.youtube.com/watch?v=${id}`,
    source: 'youtube' as const,
    durationMs: 200_000,
    author: null,
    thumbnail: null,
    live: false,
  });
  const snapshot = {
    voiceChannelId: MUSIC,
    textChannelId: TEXT,
    loop: 'queue' as const,
    current: { track: track('a'), requesterId: 'u1' },
    positionMs: 61_000,
    queue: [
      { track: track('b'), requesterId: 'u2' },
      { track: track('c'), requesterId: 'u1' },
    ],
  };
  const flush = async () => {
    for (let i = 0; i < 30; i++) await Promise.resolve();
  };

  it('stores and reads back the player, and skips unreadable rows', () => {
    const w = world();
    w.repo.savePlayer(TEST_GUILD_ID, snapshot, 1);
    expect(w.repo.loadPlayer(TEST_GUILD_ID)).toEqual(snapshot);
    expect(w.repo.savedPlayers()).toEqual([TEST_GUILD_ID]);
    w.ctx.db.prepare('UPDATE music_queue SET track = ? WHERE position = 0').run('{"title":1}');
    expect(w.repo.loadPlayer(TEST_GUILD_ID)?.queue).toHaveLength(1);
    w.repo.savePosition(TEST_GUILD_ID, 90_000, 2);
    expect(w.repo.loadPlayer(TEST_GUILD_ID)?.positionMs).toBe(90_000);
    w.repo.clearPlayer(TEST_GUILD_ID, 3);
    expect(w.repo.loadPlayer(TEST_GUILD_ID)).toBeNull();
    expect(w.repo.savedPlayers()).toEqual([]);
  });

  it('a broken saved track means nothing to resume', () => {
    const w = world();
    w.repo.savePlayer(TEST_GUILD_ID, snapshot, 1);
    w.ctx.db.prepare('UPDATE music_state SET current_track = ?').run('not json');
    expect(w.repo.loadPlayer(TEST_GUILD_ID)).toBeNull();
  });

  it('rejoins the music channel and continues instead of going home', async () => {
    const w = world({ 'https://www.youtube.com/watch?v=a': entry('a') });
    w.repo.stay(TEST_GUILD_ID, HOME, null, 0);
    w.repo.savePlayer(TEST_GUILD_ID, snapshot, 1);
    w.listen(MUSIC);
    await ready(w.ctx);
    await flush();
    expect(fake.botChannel.id).toBe(MUSIC);
    const player = musicFor(w.ctx).get(TEST_GUILD_ID)!;
    expect(player.queue.current?.track.url).toBe('https://www.youtube.com/watch?v=a');
    expect(player.queue.items.map((i) => i.requesterId)).toEqual(['u2', 'u1']);
    expect(player.queue.loop).toBe('queue');
    expect(w.repo.get(TEST_GUILD_ID)?.homeChannelId).toBe(HOME);
  });

  it('does not resume for an empty channel, and goes home instead', async () => {
    const w = world();
    w.repo.stay(TEST_GUILD_ID, HOME, null, 0);
    w.repo.savePlayer(TEST_GUILD_ID, snapshot, 1);
    await ready(w.ctx);
    expect(musicFor(w.ctx).get(TEST_GUILD_ID)).toBeUndefined();
    expect(fake.botChannel.id).toBe(HOME);
    expect(w.repo.savedPlayers()).toEqual([]);
  });

  it('leaves another process its saved music', async () => {
    const w = world();
    (w.ctx as { handlesGuild: (id: string) => boolean }).handlesGuild = () => false;
    w.repo.savePlayer(TEST_GUILD_ID, snapshot, 1);
    await ready(w.ctx);
    expect(w.repo.savedPlayers()).toEqual([TEST_GUILD_ID]);
  });

  it('saves on shutdown, and /stop forgets', async () => {
    const w = world({ 'ytsearch1:a': entry('a'), 'ytsearch1:b': entry('b') });
    await w.run(playCommand, { lagu: opt.string('a') });
    await w.run(playCommand, { lagu: opt.string('b') });
    expect(w.repo.loadPlayer(TEST_GUILD_ID)?.queue.map((i) => i.track.title)).toEqual(['Song b']);
    await module.dispose!(w.ctx);
    expect(w.repo.loadPlayer(TEST_GUILD_ID)?.current.track.title).toBe('Song a');

    const v = world({ 'ytsearch1:a': entry('a') });
    await v.run(playCommand, { lagu: opt.string('a') });
    await v.run(stopCommand);
    expect(v.repo.loadPlayer(TEST_GUILD_ID)).toBeNull();
  });
});
