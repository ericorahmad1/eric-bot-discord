import type { CommandContext, ModuleContext } from '#core';
import {
  createFakeClock,
  createTestContext,
  createTestModuleContext,
  opt,
  replyText,
  TEST_GUILD_ID,
} from '#core/testing';
import type { User, VoiceState } from 'discord.js';
import { describe, expect, it } from 'vitest';
import { voicetimeCommand } from '../commands/voicetime.js';
import { events } from '../events.js';
import module from '../index.js';
import { VoiceTrackerRepository } from '../repository.js';
import { syncAll } from '../tracker.js';

const MIN = 60_000;

interface FakeVoice {
  userId: string;
  channelId: string | null;
  bot?: boolean;
}

function fakeGuild(id: string, voices: FakeVoice[], afkChannelId: string | null = 'afk') {
  return {
    id,
    afkChannelId,
    voiceStates: {
      cache: new Map(
        voices.map((v) => [
          v.userId,
          { id: v.userId, channelId: v.channelId, member: { user: { bot: v.bot ?? false } } },
        ]),
      ),
    },
  };
}

function context(
  guilds: ReturnType<typeof fakeGuild>[],
  options: { enabled?: (guildId: string) => boolean } = {},
) {
  const base = createTestModuleContext(module);
  const ctx = {
    ...base,
    client: { guilds: { cache: new Map(guilds.map((g) => [g.id, g])) } },
    isEnabled: options.enabled ?? (() => true),
  } as unknown as ModuleContext;
  return { ctx, repo: new VoiceTrackerRepository(base.db) };
}

describe('syncAll', () => {
  it('closes sessions left open by a restart at the last heartbeat', () => {
    const clock = createFakeClock();
    const guild = fakeGuild('g', [
      { userId: 'stays', channelId: 'c1' },
      { userId: 'new', channelId: 'c2' },
      { userId: 'sleepy', channelId: 'afk' },
      { userId: 'robot', channelId: 'c1', bot: true },
    ]);
    const { ctx, repo } = context([guild]);
    repo.open('g', 'stays', 'c1', clock.now() - 60 * MIN);
    repo.open('g', 'gone', 'c1', clock.now() - 60 * MIN);
    repo.open('left-guild', 'x', 'c7', clock.now() - 60 * MIN);
    repo.saveHeartbeat(clock.now() - 30 * MIN);

    syncAll(ctx, true, clock.now);

    expect(repo.openSessions('g').map((s) => s.userId)).toEqual(['stays', 'new']);
    expect(repo.recent('g', 'gone', 1)[0]?.leftAt).toBe(clock.now() - 30 * MIN);
    expect(repo.openSessions('left-guild')).toEqual([]);
    expect(repo.heartbeat()).toBe(clock.now());
  });

  it('waits for the startup sync, then repairs every minute', () => {
    const clock = createFakeClock();
    const guild = fakeGuild('g', [{ userId: 'u', channelId: 'c1' }]);
    const { ctx, repo } = context([guild]);
    syncAll(ctx, false, clock.now);
    expect(repo.openSessions('g')).toEqual([]);
    syncAll(ctx, true, clock.now);
    guild.voiceStates.cache.clear();
    clock.advance(MIN);
    syncAll(ctx, false, clock.now);
    expect(repo.openSessions('g')).toEqual([]);
    expect(repo.recent('g', 'u', 1)[0]?.leftAt).toBe(clock.now());
  });

  it('ends sessions in guilds where the module is off', () => {
    const clock = createFakeClock();
    const guild = fakeGuild('g', [{ userId: 'u', channelId: 'c1' }]);
    const { ctx, repo } = context([guild], { enabled: () => false });
    repo.open('g', 'u', 'c1', clock.now() - MIN);
    syncAll(ctx, true, clock.now);
    expect(repo.openSessions('g')).toEqual([]);
  });
});

describe('voiceStateUpdate', () => {
  const handler = events.find((e) => e.event === 'voiceStateUpdate');
  const state = (channelId: string | null, bot = false) =>
    ({
      channelId,
      guild: { id: 'g', afkChannelId: 'afk' },
      member: { id: 'u', user: { bot } },
    }) as unknown as VoiceState;
  const fire = (ctx: ModuleContext, before: VoiceState, after: VoiceState) =>
    (handler?.handle as (c: ModuleContext, b: VoiceState, a: VoiceState) => void)(
      ctx,
      before,
      after,
    );

  it('opens on join, switches on move, closes on leave and in the AFK channel', () => {
    const { ctx, repo } = context([]);
    fire(ctx, state(null), state('c1'));
    expect(repo.openSessions('g').map((s) => s.channelId)).toEqual(['c1']);
    fire(ctx, state('c1'), state('c1')); // mute or deafen
    fire(ctx, state('c1'), state('c2'));
    expect(repo.openSessions('g').map((s) => s.channelId)).toEqual(['c2']);
    fire(ctx, state('c2'), state('afk'));
    expect(repo.openSessions('g')).toEqual([]);
    fire(ctx, state('afk'), state('c1'));
    fire(ctx, state('c1'), state(null));
    expect(repo.openSessions('g')).toEqual([]);
    expect(repo.recent('g', 'u', 10)).toHaveLength(3);
  });

  it('ignores bots', () => {
    const { ctx, repo } = context([]);
    fire(ctx, state(null, true), state('c1', true));
    expect(repo.recent('g', 'u', 10)).toEqual([]);
  });
});

describe('/voicetime', () => {
  const run = async (ctx: CommandContext) => {
    if (!voicetimeCommand.execute) throw new Error('expected a plain command');
    await voicetimeCommand.execute(ctx);
  };

  it('says when there is nothing recorded yet', async () => {
    const moduleCtx = createTestModuleContext(module);
    const ctx = createTestContext({
      module: moduleCtx,
      overrides: { member: { displayName: 'Rin' } as unknown as CommandContext['member'] },
    });
    await run(ctx);
    expect(replyText(ctx.replies[0])).toBe('Belum ada catatan voice untuk Rin.');
  });

  it('shows another member’s time to anyone', async () => {
    const moduleCtx = createTestModuleContext(module);
    const repo = new VoiceTrackerRepository(moduleCtx.db);
    const now = Date.now();
    repo.open(TEST_GUILD_ID, 'friend', 'c1', now - 90 * MIN);
    repo.closeOpen(TEST_GUILD_ID, 'friend', now - 30 * MIN);
    const friend = { id: 'friend', username: 'friend', bot: false } as unknown as User;
    const ctx = createTestContext({ module: moduleCtx, options: { member: opt.user(friend) } });
    await run(ctx);
    const reply = ctx.replies[0];
    expect(reply?.ephemeral).toBe(false);
    const embed = (
      reply?.payload as {
        embeds: { toJSON(): { title: string; fields: { name: string; value: string }[] } }[];
      }
    ).embeds[0]!.toJSON();
    expect(embed.title).toContain('friend');
    expect(embed.fields.find((f) => f.name === '7 hari')?.value).toBe('1 jam');
  });

  it('refuses bots', async () => {
    const moduleCtx = createTestModuleContext(module);
    const bot = { id: 'b', username: 'bot', bot: true } as unknown as User;
    const ctx = createTestContext({ module: moduleCtx, options: { member: opt.user(bot) } });
    await run(ctx);
    expect(replyText(ctx.replies[0])).toContain('tidak dicatat');
  });
});
