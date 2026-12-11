import type { BusEvents } from '#core';
import {
  createTestContext,
  createTestModuleContext,
  opt,
  replyText,
  TEST_GUILD_ID,
} from '#core/testing';
import {
  ChannelType,
  PermissionsBitField,
  type GuildBasedChannel,
  type GuildMember,
  type PermissionOverwriteOptions,
  type PermissionsString,
  type Role,
  type User,
} from 'discord.js';
import { describe, expect, it, vi } from 'vitest';
import { announcementText, pingFor } from '../commands/announce.js';
import { channelCommand } from '../commands/channel.js';
import { roleCommand } from '../commands/role.js';
import { parseSlowmode } from '../commands/slowmode.js';
import module from '../index.js';
import { LockRepository } from '../repository.js';

const ADMIN = '700000000000000001';
const TARGET = '700000000000000002';
const BOT = '700000000000000003';
const CHANNEL = '700000000000000004';
const ROLE = '700000000000000005';

const highest = (position: number) => ({ roles: { highest: { position } } });

describe('parseSlowmode', () => {
  it.each([
    ['10', 10],
    ['30s', 30],
    ['5m', 300],
    ['1j', 3600],
    ['off', 0],
    ['0', 0],
  ])('%s → %i detik', (text, seconds) => {
    expect(parseSlowmode(text)).toBe(seconds);
  });

  it.each(['', 'abc', '0s'])('rejects %j', (text) => {
    expect(parseSlowmode(text)).toBeNull();
  });
});

describe('announce helpers', () => {
  it('turns \\n into line breaks', () => {
    expect(announcementText('Halo\\nsemua ')).toBe('Halo\nsemua');
  });

  it('pings only the chosen role', () => {
    expect(pingFor({ id: ROLE, mentionable: true }, TEST_GUILD_ID)).toEqual({
      content: `<@&${ROLE}>`,
      allowedMentions: { roles: [ROLE] },
      needsMentionEveryone: false,
    });
    expect(pingFor({ id: TEST_GUILD_ID, mentionable: true }, TEST_GUILD_ID)).toMatchObject({
      content: '@everyone',
      needsMentionEveryone: true,
    });
    expect(pingFor({ id: ROLE, mentionable: false }, TEST_GUILD_ID).needsMentionEveryone).toBe(
      true,
    );
  });
});

function roleContext(action: 'add' | 'remove', hasRole: boolean, rolePosition = 5) {
  const moduleCtx = createTestModuleContext(module);
  const events: BusEvents['management.roleChanged'][] = [];
  moduleCtx.bus.on('management.roleChanged', (event) => {
    events.push(event);
  });
  const add = vi.fn(() => Promise.resolve());
  const remove = vi.fn(() => Promise.resolve());
  const user = { id: TARGET, username: 'target' } as unknown as User;
  const member = {
    id: TARGET,
    user,
    ...highest(2),
    roles: { highest: { position: 2 }, cache: new Map(hasRole ? [[ROLE, {}]] : []), add, remove },
  } as unknown as GuildMember;
  const role = {
    id: ROLE,
    managed: false,
    position: rolePosition,
    permissions: new PermissionsBitField(0n),
  } as unknown as Role;
  const ctx = createTestContext({
    module: moduleCtx,
    userId: ADMIN,
    options: { user: opt.user(user, member), role: opt.role(role) },
    overrides: {
      guild: {
        id: TEST_GUILD_ID,
        ownerId: '1',
        members: { me: { id: BOT, ...highest(50) } },
      } as never,
      member: { id: ADMIN, ...highest(10) } as unknown as GuildMember,
    },
  });
  const sub = roleCommand.subcommands.find((s) => s.name === action)!;
  return { ctx, sub, add, remove, events };
}

describe('/role', () => {
  it('gives a role and reports it', async () => {
    const { ctx, sub, add, events } = roleContext('add', false);
    await sub.execute(ctx);
    expect(add).toHaveBeenCalledOnce();
    expect(events).toEqual([
      expect.objectContaining({ action: 'add', roleId: ROLE, moderatorId: ADMIN }),
    ]);
    expect(replyText(ctx.replies[0])).toMatch(/sekarang punya role/);
  });

  it('removes a role', async () => {
    const { ctx, sub, remove } = roleContext('remove', true);
    await sub.execute(ctx);
    expect(remove).toHaveBeenCalledOnce();
  });

  it('does nothing when the member already has it', async () => {
    const { ctx, sub, add } = roleContext('add', true);
    await sub.execute(ctx);
    expect(add).not.toHaveBeenCalled();
    expect(replyText(ctx.replies[0])).toMatch(/sudah punya/);
  });

  it('refuses roles at or above the caller', async () => {
    const { ctx, sub, add } = roleContext('add', false, 10);
    await sub.execute(ctx);
    expect(add).not.toHaveBeenCalled();
    expect(ctx.replies[0]?.ephemeral).toBe(true);
  });
});

/** Just enough of a channel's permission overwrites to lock and unlock it. */
function fakeChannel(everyoneDenies: PermissionsString[] = []) {
  const cache = new Map<string, { allow: Set<string>; deny: Set<string> }>();
  const view = (id: string) => {
    const entry = cache.get(id);
    if (!entry) return undefined;
    const bits = (set: Set<string>) => ({
      has: (flag: string) => set.has(flag),
      bitfield: BigInt(set.size),
    });
    return {
      allow: bits(entry.allow),
      deny: bits(entry.deny),
      delete: () => {
        cache.delete(id);
        return Promise.resolve();
      },
    };
  };
  if (everyoneDenies.length > 0) {
    cache.set(TEST_GUILD_ID, { allow: new Set(), deny: new Set(everyoneDenies) });
  }
  const edit = vi.fn((target: { id: string }, options: PermissionOverwriteOptions) => {
    const entry = cache.get(target.id) ?? { allow: new Set<string>(), deny: new Set<string>() };
    for (const [flag, value] of Object.entries(options)) {
      entry.allow.delete(flag);
      entry.deny.delete(flag);
      if (value === true) entry.allow.add(flag);
      if (value === false) entry.deny.add(flag);
    }
    cache.set(target.id, entry);
    return Promise.resolve();
  });
  const channel = {
    id: CHANNEL,
    type: ChannelType.GuildText,
    isThread: () => false,
    isVoiceBased: () => false,
    isTextBased: () => true,
    permissionsFor: () => ({ has: () => true }),
    send: vi.fn(() => Promise.resolve()),
    permissionOverwrites: {
      edit,
      cache: { get: view },
    },
  };
  return { channel, cache, edit };
}

function channelContext(channel: unknown, moduleCtx = createTestModuleContext(module)) {
  return createTestContext({
    module: moduleCtx,
    userId: ADMIN,
    options: { channel: opt.channel(channel as GuildBasedChannel) },
    overrides: {
      guild: {
        id: TEST_GUILD_ID,
        roles: { everyone: { id: TEST_GUILD_ID } },
        members: { me: { id: BOT } },
      } as never,
    },
  });
}

const sub = (name: string) => channelCommand.subcommands.find((s) => s.name === name)!;

describe('/channel lock and unlock', () => {
  it('locks, then restores exactly the previous permissions', async () => {
    const moduleCtx = createTestModuleContext(module);
    const { channel, cache } = fakeChannel();
    await sub('lock').execute(channelContext(channel, moduleCtx));
    expect([...cache.get(TEST_GUILD_ID)!.deny]).toContain('SendMessages');
    expect([...cache.get(BOT)!.allow]).toContain('SendMessages');
    expect(new LockRepository(moduleCtx.db).get(TEST_GUILD_ID, CHANNEL)).not.toBeNull();
    expect(channel.send).toHaveBeenCalledOnce();

    const ctx = channelContext(channel, moduleCtx);
    await sub('unlock').execute(ctx);
    expect(cache.has(TEST_GUILD_ID)).toBe(false);
    expect(cache.has(BOT)).toBe(false);
    expect(new LockRepository(moduleCtx.db).get(TEST_GUILD_ID, CHANNEL)).toBeNull();
    expect(replyText(ctx.replies[0])).toMatch(/dibuka lagi/);
  });

  it('refuses to lock a channel twice', async () => {
    const moduleCtx = createTestModuleContext(module);
    const { channel, edit } = fakeChannel();
    await sub('lock').execute(channelContext(channel, moduleCtx));
    const ctx = channelContext(channel, moduleCtx);
    await sub('lock').execute(ctx);
    expect(edit).toHaveBeenCalledTimes(2);
    expect(replyText(ctx.replies[0])).toMatch(/sudah dikunci/);
  });

  it('leaves channels that are read-only by design alone', async () => {
    const { channel, edit } = fakeChannel(['SendMessages']);
    const ctx = channelContext(channel);
    await sub('lock').execute(ctx);
    expect(edit).not.toHaveBeenCalled();
    expect(replyText(ctx.replies[0])).toMatch(/sudah tidak bisa menulis/);
  });

  it('will not open a channel it did not lock', async () => {
    const { channel, edit } = fakeChannel(['SendMessages']);
    const ctx = channelContext(channel);
    await sub('unlock').execute(ctx);
    expect(edit).not.toHaveBeenCalled();
    expect(replyText(ctx.replies[0])).toMatch(/tidak dikunci lewat bot/);
  });
});
