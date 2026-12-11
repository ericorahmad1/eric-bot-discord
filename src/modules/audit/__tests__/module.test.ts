import { defineBotConfig } from '#core';
import { createTestContext, createTestModuleContext, opt, replyText } from '#core/testing';
import type { User } from 'discord.js';
import { describe, expect, it } from 'vitest';
import { subscribeToBus } from '../bus.js';
import { auditCommand } from '../commands/audit.js';
import { recorderFor } from '../context.js';
import module from '../index.js';
import { retentionJob } from '../jobs/retention.js';
import { AuditRepository } from '../repository.js';

const G = '100000000000000001';
const flush = () => new Promise((resolve) => setTimeout(resolve, 0));

function setup(storeMessageContent = true) {
  const ctx = createTestModuleContext(module, {
    botConfig: defineBotConfig({
      id: 't',
      displayName: 'T',
      audit: { retentionDays: 30, storeMessageContent },
    }),
  });
  subscribeToBus(ctx);
  return { ctx, repository: new AuditRepository(ctx.db) };
}

describe('bus subscriptions', () => {
  it('logs moderation actions and remembers bans to avoid double entries', async () => {
    const { ctx, repository } = setup();
    ctx.bus.emit('moderation.action', {
      guildId: G,
      action: 'ban',
      targetId: 'u',
      moderatorId: 'm',
      reason: 'raid',
    });
    await flush();
    const [entry] = repository.forUser(G, 'u', 5);
    expect(entry).toMatchObject({ type: 'moderation.ban', actorId: 'm', data: { reason: 'raid' } });
    const recent = recorderFor(ctx).recent;
    expect(recent.consume('ban:u')).toBe(true);
    expect(recent.consume('left:u')).toBe(true);
  });

  it('logs /role with its moderator and skips the gateway copy', async () => {
    const { ctx, repository } = setup();
    ctx.bus.emit('management.roleChanged', {
      guildId: G,
      action: 'add',
      targetId: 'u',
      roleId: 'r',
      moderatorId: 'm',
      reason: null,
    });
    await flush();
    const [entry] = repository.forUser(G, 'u', 5);
    expect(entry).toMatchObject({
      type: 'management.roleAdded',
      actorId: 'm',
      data: { roleId: 'r' },
    });
    expect(recorderFor(ctx).recent.consume('role:u:r')).toBe(true);
  });

  it('logs channel locks, slowmode and announcements', async () => {
    const { ctx, repository } = setup();
    ctx.bus.emit('management.channelLock', {
      guildId: G,
      channelId: 'c',
      locked: true,
      moderatorId: 'm',
      reason: 'ribut',
    });
    ctx.bus.emit('management.slowmode', {
      guildId: G,
      channelId: 'c',
      seconds: 30,
      moderatorId: 'm',
    });
    ctx.bus.emit('management.announced', {
      guildId: G,
      channelId: 'c',
      messageId: 'x',
      url: 'https://discord.com/channels/1/2/3',
      moderatorId: 'm',
      pingRoleId: null,
    });
    await flush();
    const types = repository.forUser(G, 'm', 10).map((entry) => entry.type);
    expect(types).toEqual(
      expect.arrayContaining([
        'management.channelLocked',
        'management.slowmode',
        'management.announced',
      ]),
    );
  });

  it('logs refused commands (QA #5) but not cooldowns', async () => {
    const { ctx, repository } = setup();
    ctx.bus.emit('command.denied', {
      guildId: G,
      userId: 'u',
      command: 'warn',
      reason: 'access',
      detail: 'mod',
    });
    ctx.bus.emit('command.denied', {
      guildId: G,
      userId: 'u',
      command: 'warn',
      reason: 'module-disabled',
    });
    await flush();
    const entries = repository.forUser(G, 'u', 5);
    expect(entries).toHaveLength(1);
    expect(entries[0]?.data).toEqual({ command: 'warn', required: 'moderator' });
  });
});

describe('retention job', () => {
  it('removes entries older than the bot retention', async () => {
    const { ctx, repository } = setup();
    repository.insert(
      { guildId: G, type: 'member.joined', targetId: 'u' },
      Date.now() - 31 * 86_400_000,
    );
    repository.insert({ guildId: G, type: 'member.left', targetId: 'u' }, Date.now());
    await retentionJob.run(ctx);
    expect(repository.forUser(G, 'u', 5).map((e) => e.type)).toEqual(['member.left']);
  });
});

describe('/audit', () => {
  const sub = (name: string) => auditCommand.subcommands.find((s) => s.name === name)!;

  it('lets admins switch message content off per guild', async () => {
    const { ctx: moduleCtx } = setup(true);
    const ctx = createTestContext({ module: moduleCtx, options: { aktif: opt.boolean(false) } });
    await sub('isi').execute(ctx);
    expect(replyText(ctx.replies[0])).toMatch(/tidak disimpan lagi/);
    await recorderFor(moduleCtx).record({
      guildId: ctx.guild.id,
      type: 'message.deleted',
      targetId: 'u',
      data: { content: 'x' },
    });
    expect(new AuditRepository(moduleCtx.db).forUser(ctx.guild.id, 'u', 1)[0]?.data).toEqual({
      contentHidden: true,
    });
  });

  it('shows a user history', async () => {
    const { ctx: moduleCtx } = setup();
    const user = { id: 'u', username: 'budi' } as unknown as User;
    const ctx = createTestContext({ module: moduleCtx, options: { user: opt.user(user) } });
    new AuditRepository(moduleCtx.db).insert(
      { guildId: ctx.guild.id, type: 'member.joined', targetId: 'u', data: { username: 'budi' } },
      1_000_000,
    );
    await sub('cari').execute(ctx);
    expect(replyText(ctx.replies[0])).toContain('📥 Member masuk');
  });
});
