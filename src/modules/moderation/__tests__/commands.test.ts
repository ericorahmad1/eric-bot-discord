import type { BusEvents } from '#core';
import {
  createTestContext,
  createTestModuleContext,
  opt,
  replyText,
  TEST_GUILD_ID,
  TEST_OWNER_ID,
} from '#core/testing';
import type { Client, Guild, GuildMember, User } from 'discord.js';
import { describe, expect, it, vi } from 'vitest';
import { selectForPurge } from '../commands/purge.js';
import { warnCommand } from '../commands/warn.js';
import module from '../index.js';

const MOD = '700000000000000001';
const TARGET = '700000000000000002';
const BOT = '700000000000000003';

const roles = (position: number) => ({ roles: { highest: { position } } });

function fakeUser(id: string, dm = true) {
  const send = vi.fn(() => (dm ? Promise.resolve() : Promise.reject(new Error('DMs closed'))));
  const user = { id, username: `user-${id.slice(-1)}`, send } as unknown as User;
  return { user, send };
}

function warnContext(targetRole: number, dm = true) {
  const moduleCtx = createTestModuleContext(module);
  const events: BusEvents['moderation.action'][] = [];
  moduleCtx.bus.on('moderation.action', (event) => {
    events.push(event);
  });
  const { user, send } = fakeUser(TARGET, dm);
  const member = { id: TARGET, user, ...roles(targetRole) } as unknown as GuildMember;
  const ctx = createTestContext({
    module: moduleCtx,
    userId: MOD,
    options: { user: opt.user(user, member), alasan: opt.string('spam link') },
    overrides: {
      guild: {
        id: TEST_GUILD_ID,
        name: 'Test',
        ownerId: TEST_OWNER_ID,
        members: { me: roles(50) },
      } as unknown as Guild,
      member: { id: MOD, ...roles(10) } as unknown as GuildMember,
      client: { user: { id: BOT } } as unknown as Client<true>,
    },
  });
  return { ctx, events, send };
}

describe('/warn', () => {
  it('records the warning, tells the user, emits an event and replies', async () => {
    const { ctx, events, send } = warnContext(5);
    await warnCommand.execute(ctx);
    expect(send).toHaveBeenCalledOnce();
    expect(events).toEqual([
      expect.objectContaining({
        action: 'warn',
        targetId: TARGET,
        moderatorId: MOD,
        reason: 'spam link',
      }),
    ]);
    expect(replyText(ctx.replies[0])).toMatch(/mendapat peringatan \(#1, total 1 aktif\)/);
  });

  it('still warns when DMs are closed, and says so', async () => {
    const { ctx } = warnContext(5, false);
    await warnCommand.execute(ctx);
    expect(replyText(ctx.replies[0])).toMatch(/DM ke user tidak terkirim/);
  });

  it('refuses members with an equal or higher role', async () => {
    const { ctx, events } = warnContext(10);
    await warnCommand.execute(ctx);
    expect(events).toHaveLength(0);
    expect(ctx.replies[0]?.ephemeral).toBe(true);
    expect(replyText(ctx.replies[0])).toMatch(/lebih tinggi dari role kamu/);
  });
});

describe('selectForPurge', () => {
  const now = Date.UTC(2026, 0, 20);
  const msg = (id: string, author: string, ageDays: number) =>
    ({
      id,
      author: { id: author },
      createdTimestamp: now - ageDays * 86_400_000,
    }) as unknown as Parameters<typeof selectForPurge>[0][number];
  const messages = [
    msg('cmd', MOD, 0),
    msg('a', TARGET, 0),
    msg('b', MOD, 1),
    msg('c', TARGET, 2),
    msg('old', TARGET, 15),
  ];

  it('takes the newest messages, skipping the command message and messages over 14 days', () => {
    expect(selectForPurge(messages, { amount: 10, userId: null, excludeId: 'cmd', now })).toEqual([
      'a',
      'b',
      'c',
    ]);
    expect(selectForPurge(messages, { amount: 2, userId: null, excludeId: 'cmd', now })).toEqual([
      'a',
      'b',
    ]);
  });

  it('can limit to one user', () => {
    expect(selectForPurge(messages, { amount: 10, userId: TARGET, excludeId: null, now })).toEqual([
      'a',
      'c',
    ]);
  });
});
