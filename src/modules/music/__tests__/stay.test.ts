import type { ModuleContext } from '#core';
import {
  createTestContext,
  createTestModuleContext,
  opt,
  replyText,
  TEST_GUILD_ID,
} from '#core/testing';
import { ChannelType, type GuildBasedChannel, type GuildMember } from 'discord.js';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const voice = vi.hoisted(() => {
  const connections = new Map<string, FakeConnection>();
  interface FakeConnection {
    joinConfig: { guildId: string; channelId: string };
    state: { status: string };
    on: (event: string, handler: (...args: unknown[]) => void) => void;
    destroy: () => void;
    handlers: Map<string, (...args: unknown[]) => void>;
  }
  const control = { failJoin: false };
  return {
    connections,
    control,
    joinVoiceChannel: (config: { guildId: string; channelId: string }) => {
      const existing = connections.get(config.guildId);
      if (existing) {
        existing.joinConfig = config;
        return existing;
      }
      const connection: FakeConnection = {
        joinConfig: config,
        state: { status: 'signalling' },
        handlers: new Map(),
        on(event, handler) {
          this.handlers.set(event, handler);
        },
        destroy() {
          this.state.status = 'destroyed';
          connections.delete(config.guildId);
        },
      };
      connections.set(config.guildId, connection);
      return connection;
    },
    entersState: (connection: FakeConnection, status: string) => {
      if (control.failJoin) return Promise.reject(new Error('timeout'));
      connection.state.status = status;
      return Promise.resolve(connection);
    },
  };
});

vi.mock('@discordjs/voice', () => ({
  VoiceConnectionStatus: {
    Ready: 'ready',
    Signalling: 'signalling',
    Connecting: 'connecting',
    Disconnected: 'disconnected',
    Destroyed: 'destroyed',
  },
  joinVoiceChannel: voice.joinVoiceChannel,
  entersState: voice.entersState,
  getVoiceConnection: (guildId: string) => voice.connections.get(guildId),
  getVoiceConnections: () => voice.connections,
}));

const { joinCommand, leaveCommand } = await import('../commands/stay.js');
const { events } = await import('../events.js');
const { default: module } = await import('../index.js');
const { MusicRepository } = await import('../repository.js');
const { timing, voiceFor } = await import('../voice.js');

const HOME = '950000000000000001';
const OTHER = '950000000000000002';
const TEXT = '950000000000000003';
const BOT = '950000000000000009';

function voiceChannel(id: string, over: Partial<Record<string, unknown>> = {}) {
  return {
    id,
    type: ChannelType.GuildVoice,
    joinable: true,
    isVoiceBased: () => true,
    permissionsFor: () => ({ has: () => true }),
    ...over,
  };
}

function world() {
  const channels = new Map<string, unknown>([
    [HOME, voiceChannel(HOME)],
    [OTHER, voiceChannel(OTHER)],
  ]);
  const guild = {
    id: TEST_GUILD_ID,
    voiceAdapterCreator: () => ({}),
    channels: { cache: channels },
    members: { me: { id: BOT, voice: { channelId: null as string | null } } },
  };
  const ctx = createTestModuleContext(module);
  (ctx as { client: unknown }).client = {
    user: { id: BOT },
    guilds: { cache: new Map([[TEST_GUILD_ID, guild]]) },
  };
  const repo = new MusicRepository(ctx.db);
  const command = (
    which: typeof joinCommand | typeof leaveCommand,
    options: Parameters<typeof createTestContext>[0]['options'] = {},
    inVoice: string | null = HOME,
  ) => {
    const test = createTestContext({
      module: ctx,
      options,
      overrides: {
        guild: guild as never,
        channel: { id: TEXT } as never,
        member: {
          voice: { channel: inVoice ? channels.get(inVoice) : null },
        } as unknown as GuildMember,
      },
    });
    return which.execute(test).then(() => test);
  };
  return { ctx, guild, channels, repo, command };
}

const run = (event: string, ctx: ModuleContext, ...args: unknown[]) =>
  (events.find((e) => e.event === event)!.handle as (...a: unknown[]) => Promise<void>)(
    ctx,
    ...args,
  );

beforeEach(() => {
  voice.connections.clear();
  voice.control.failJoin = false;
});

afterEach(() => {
  vi.useRealTimers();
});

describe('/join', () => {
  it("joins the caller's channel and remembers it for 24/7", async () => {
    const w = world();
    const test = await w.command(joinCommand);
    expect(voice.connections.get(TEST_GUILD_ID)?.joinConfig.channelId).toBe(HOME);
    expect(w.repo.get(TEST_GUILD_ID)).toEqual({
      guildId: TEST_GUILD_ID,
      is247: true,
      homeChannelId: HOME,
      textChannelId: TEXT,
    });
    expect(replyText(test.replies[0])).toMatch(/24 jam/);
  });

  it('joins a chosen channel', async () => {
    const w = world();
    await w.command(
      joinCommand,
      { channel: opt.channel(w.channels.get(OTHER) as GuildBasedChannel) },
      null,
    );
    expect(w.repo.get(TEST_GUILD_ID)?.homeChannelId).toBe(OTHER);
  });

  it.each([
    ['no channel at all', {}, null, /Masuk ke voice channel dulu/],
    ['a text channel', { type: ChannelType.GuildText }, HOME, /bukan voice channel/],
    ['missing permissions', { permissionsFor: () => ({ has: () => false }) }, HOME, /izin/],
    ['a full channel', { joinable: false }, HOME, /penuh/],
  ] as const)('refuses %s', async (_, patch, inVoice, message) => {
    const w = world();
    w.channels.set(HOME, voiceChannel(HOME, patch));
    const test = await w.command(joinCommand, {}, inVoice);
    expect(voice.connections.size).toBe(0);
    expect(w.repo.get(TEST_GUILD_ID)).toBeNull();
    expect(replyText(test.replies[0])).toMatch(message);
  });

  it('says so when the connection fails, and keeps 24/7 off', async () => {
    const w = world();
    voice.control.failJoin = true;
    const test = await w.command(joinCommand);
    expect(w.repo.get(TEST_GUILD_ID)).toBeNull();
    expect(replyText(test.replies[0])).toMatch(/gagal tersambung/);
  });
});

describe('/leave', () => {
  it('leaves and turns 24/7 off', async () => {
    const w = world();
    await w.command(joinCommand);
    const test = await w.command(leaveCommand);
    expect(voice.connections.size).toBe(0);
    expect(w.repo.get(TEST_GUILD_ID)?.is247).toBe(false);
    expect(replyText(test.replies[0])).toMatch(/Mode 24\/7 mati/);
  });

  it('says when the bot is not in voice', async () => {
    const w = world();
    const test = await w.command(leaveCommand);
    expect(replyText(test.replies[0])).toMatch(/tidak di voice channel/);
  });
});

describe('voice events', () => {
  const state = (channelId: string | null) => ({
    id: BOT,
    channelId,
    guild: { id: TEST_GUILD_ID },
  });

  it('a member disconnecting the bot counts as /leave', async () => {
    const w = world();
    await w.command(joinCommand);
    await run('voiceStateUpdate', w.ctx, state(HOME), state(null));
    expect(w.repo.get(TEST_GUILD_ID)?.is247).toBe(false);
  });

  it('leaving on purpose (shutdown) keeps 24/7 on', async () => {
    const w = world();
    await w.command(joinCommand);
    voiceFor(w.ctx).destroyAll();
    await run('voiceStateUpdate', w.ctx, state(HOME), state(null));
    expect(w.repo.get(TEST_GUILD_ID)?.is247).toBe(true);
  });

  it('moving the bot makes the new channel home', async () => {
    const w = world();
    await w.command(joinCommand);
    await run('voiceStateUpdate', w.ctx, state(HOME), state(OTHER));
    expect(w.repo.get(TEST_GUILD_ID)?.homeChannelId).toBe(OTHER);
  });

  it('ignores other members', async () => {
    const w = world();
    await w.command(joinCommand);
    await run('voiceStateUpdate', w.ctx, { ...state(HOME), id: '1' }, { ...state(null), id: '1' });
    expect(w.repo.get(TEST_GUILD_ID)?.is247).toBe(true);
  });

  it('a deleted home channel ends 24/7', async () => {
    const w = world();
    await w.command(joinCommand);
    await run('channelDelete', w.ctx, {
      id: HOME,
      guild: { id: TEST_GUILD_ID },
      isDMBased: () => false,
    });
    expect(w.repo.get(TEST_GUILD_ID)?.is247).toBe(false);
  });
});

describe('after a restart', () => {
  it('goes back to the home channel', async () => {
    const w = world();
    w.repo.stay(TEST_GUILD_ID, HOME, TEXT, 1);
    await run('clientReady', w.ctx, w.ctx.client);
    expect(voice.connections.get(TEST_GUILD_ID)?.joinConfig.channelId).toBe(HOME);
  });

  it('turns 24/7 off when the home channel no longer exists', async () => {
    const w = world();
    w.repo.stay(TEST_GUILD_ID, HOME, TEXT, 1);
    w.channels.delete(HOME);
    await run('clientReady', w.ctx, w.ctx.client);
    expect(voice.connections.size).toBe(0);
    expect(w.repo.get(TEST_GUILD_ID)?.is247).toBe(false);
  });

  it('keeps retrying when Discord does not let it in', async () => {
    vi.useFakeTimers();
    const w = world();
    w.repo.stay(TEST_GUILD_ID, HOME, TEXT, 1);
    voice.control.failJoin = true;
    await run('clientReady', w.ctx, w.ctx.client);
    expect(voice.connections.size).toBe(0);

    voice.control.failJoin = false;
    await vi.advanceTimersByTimeAsync(timing.rejoinMs[0]!);
    expect(voice.connections.get(TEST_GUILD_ID)?.joinConfig.channelId).toBe(HOME);
  });

  it('comes back after the connection drops for good', async () => {
    vi.useFakeTimers();
    const w = world();
    await w.command(joinCommand);
    const connection = voice.connections.get(TEST_GUILD_ID)!;
    voice.control.failJoin = true;
    connection.handlers.get('disconnected')!();
    await vi.advanceTimersByTimeAsync(0);
    expect(voice.connections.size).toBe(0);

    voice.control.failJoin = false;
    await vi.advanceTimersByTimeAsync(timing.rejoinMs[0]!);
    expect(voice.connections.get(TEST_GUILD_ID)?.joinConfig.channelId).toBe(HOME);
  });

  it('logs voice connection errors instead of crashing', async () => {
    const w = world();
    await w.command(joinCommand);
    const connection = voice.connections.get(TEST_GUILD_ID)!;
    // EventEmitter throws an 'error' event that has no listener (uncaught exception).
    const onError = connection.handlers.get('error');
    expect(onError).toBeDefined();
    expect(() => onError!(new Error('getaddrinfo ENOTFOUND voice.example'))).not.toThrow();
    expect(voice.connections.get(TEST_GUILD_ID)?.state.status).toBe('ready');
  });
});
