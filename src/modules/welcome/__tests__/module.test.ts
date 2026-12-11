import type { ModuleContext } from '#core';
import {
  createTestContext,
  createTestModuleContext,
  opt,
  replyText,
  TEST_GUILD_ID,
} from '#core/testing';
import {
  PermissionFlagsBits,
  PermissionsBitField,
  type GuildBasedChannel,
  type GuildMember,
  type Role,
} from 'discord.js';
import { beforeAll, describe, expect, it, vi } from 'vitest';
import { timing } from '../bans.js';
import { welcomeCommand } from '../commands/welcome.js';
import { events } from '../events.js';
import module from '../index.js';
import type { WelcomeSettings } from '../settings.js';

const MEMBER = '800000000000000001';
const CHANNEL = '800000000000000002';
const ROLE = '800000000000000003';
const ADMIN = '800000000000000004';

const run = (event: string, ctx: ModuleContext, ...args: unknown[]) =>
  (events.find((e) => e.event === event)!.handle as (...a: unknown[]) => Promise<void>)(
    ctx,
    ...args,
  );

function setup(patch: Partial<WelcomeSettings> = {}, options: { channel?: boolean } = {}) {
  const ctx = createTestModuleContext(module);
  ctx.guilds.ensure(TEST_GUILD_ID, 'Test Guild', { prefix: '!' });
  if (options.channel !== false) ctx.guilds.update(TEST_GUILD_ID, { welcomeChannelId: CHANNEL });
  ctx.saveSettings(TEST_GUILD_ID, { ...ctx.settings<WelcomeSettings>(TEST_GUILD_ID), ...patch });
  const send = vi.fn(() => Promise.resolve());
  const channel = {
    id: CHANNEL,
    isTextBased: () => true,
    isThread: () => false,
    permissionsFor: () => ({ has: () => true }),
    send,
  };
  const role = {
    id: ROLE,
    managed: false,
    position: 2,
    permissions: new PermissionsBitField(0n),
  };
  const guild = {
    id: TEST_GUILD_ID,
    name: 'Test Guild',
    memberCount: 42,
    iconURL: () => null,
    channels: { cache: new Map([[CHANNEL, channel]]) },
    roles: { cache: new Map([[ROLE, role]]) },
    bans: { fetch: vi.fn(() => Promise.reject(new Error('Unknown Ban'))) },
    members: {
      me: {
        roles: { highest: { position: 10 } },
        permissions: new PermissionsBitField(PermissionFlagsBits.ManageRoles),
      },
    },
  };
  const member = (over: { bot?: boolean; pending?: boolean } = {}) => {
    const add = vi.fn(() => Promise.resolve());
    const dm = vi.fn(() => Promise.resolve());
    return {
      member: {
        id: MEMBER,
        guild,
        displayName: 'Budi',
        pending: over.pending ?? false,
        partial: false,
        user: { id: MEMBER, bot: over.bot ?? false },
        displayAvatarURL: () => 'https://cdn/a.png',
        roles: { cache: new Map(), add },
        send: dm,
      },
      add,
      dm,
    };
  };
  return { ctx, send, guild, role, member };
}

describe('member joins', () => {
  it('posts the welcome, gives the auto-role, and skips the DM by default', async () => {
    const { ctx, send, member } = setup({ autoRoleId: ROLE });
    const m = member();
    await run('guildMemberAdd', ctx, m.member);
    expect(send).toHaveBeenCalledOnce();
    expect(send.mock.calls[0]).toEqual([
      expect.objectContaining({ content: `<@${MEMBER}>`, allowedMentions: { users: [MEMBER] } }),
    ]);
    expect(m.add).toHaveBeenCalledWith(expect.objectContaining({ id: ROLE }), expect.any(String));
    expect(m.dm).not.toHaveBeenCalled();
  });

  it('sends the DM when enabled, with the custom text', async () => {
    const { ctx, member } = setup({ dmEnabled: true, dmText: 'Hai {nama}' });
    const m = member();
    await run('guildMemberAdd', ctx, m.member);
    const payload = (m.dm.mock.calls[0] as unknown as [{ embeds: { toJSON(): unknown }[] }])[0];
    expect(payload.embeds[0]?.toJSON()).toMatchObject({ description: 'Hai Budi' });
  });

  it('ignores bots completely', async () => {
    const { ctx, send, member } = setup({ autoRoleId: ROLE, dmEnabled: true });
    const m = member({ bot: true });
    await run('guildMemberAdd', ctx, m.member);
    expect(send).not.toHaveBeenCalled();
    expect(m.add).not.toHaveBeenCalled();
    expect(m.dm).not.toHaveBeenCalled();
  });

  it('waits for membership screening before giving the role', async () => {
    const { ctx, send, member } = setup({ autoRoleId: ROLE });
    const pending = member({ pending: true });
    await run('guildMemberAdd', ctx, pending.member);
    expect(send).toHaveBeenCalledOnce();
    expect(pending.add).not.toHaveBeenCalled();

    const accepted = member();
    await run('guildMemberUpdate', ctx, pending.member, accepted.member);
    expect(accepted.add).toHaveBeenCalledOnce();
  });

  it('skips a role that became a staff role, but still welcomes', async () => {
    const { ctx, send, role, member } = setup({ autoRoleId: ROLE });
    role.permissions = new PermissionsBitField(PermissionFlagsBits.BanMembers);
    const m = member();
    await run('guildMemberAdd', ctx, m.member);
    expect(m.add).not.toHaveBeenCalled();
    expect(send).toHaveBeenCalledOnce();
  });

  it('still gives the role when the welcome channel cannot be used', async () => {
    const { ctx, send, guild, member } = setup({ autoRoleId: ROLE });
    guild.channels.cache.clear();
    const m = member();
    await run('guildMemberAdd', ctx, m.member);
    expect(send).not.toHaveBeenCalled();
    expect(m.add).toHaveBeenCalledOnce();
  });

  it('a failing DM does not throw', async () => {
    const { ctx, member } = setup({ dmEnabled: true });
    const m = member();
    m.dm.mockRejectedValueOnce(new Error('Cannot send messages to this user'));
    await expect(run('guildMemberAdd', ctx, m.member)).resolves.toBeUndefined();
  });
});

describe('member leaves', () => {
  beforeAll(() => {
    timing.settleMs = 0;
  });

  it('posts the goodbye without pinging', async () => {
    const { ctx, send, member } = setup();
    await run('guildMemberRemove', ctx, member().member);
    expect(send).toHaveBeenCalledWith(expect.objectContaining({ allowedMentions: { parse: [] } }));
  });

  it('stays quiet when goodbye is off', async () => {
    const { ctx, send, member } = setup({ goodbyeEnabled: false });
    await run('guildMemberRemove', ctx, member().member);
    expect(send).not.toHaveBeenCalled();
  });

  it('skips the goodbye when the ban event arrived', async () => {
    const { ctx, send, guild, member } = setup();
    await run('guildBanAdd', ctx, { guild, user: { id: MEMBER } });
    await run('guildMemberRemove', ctx, member().member);
    expect(send).not.toHaveBeenCalled();
  });

  it('asks Discord whether the member was banned when it can', async () => {
    const { ctx, send, guild, member } = setup();
    guild.members.me.permissions = new PermissionsBitField(PermissionFlagsBits.BanMembers);
    guild.bans.fetch.mockResolvedValueOnce(undefined as never);
    await run('guildMemberRemove', ctx, member().member);
    expect(guild.bans.fetch).toHaveBeenCalledWith({ user: MEMBER, force: true });
    expect(send).not.toHaveBeenCalled();
  });

  it('still says goodbye after a kick (no ban found)', async () => {
    const { ctx, send, guild, member } = setup();
    guild.members.me.permissions = new PermissionsBitField(PermissionFlagsBits.BanMembers);
    await run('guildMemberRemove', ctx, member().member);
    expect(guild.bans.fetch).toHaveBeenCalledOnce();
    expect(send).toHaveBeenCalledOnce();
  });

  it('stays quiet without a channel', async () => {
    const { ctx, send, member } = setup({}, { channel: false });
    await run('guildMemberRemove', ctx, member().member);
    expect(send).not.toHaveBeenCalled();
  });
});

describe('/welcome', () => {
  const sub = (name: string) => welcomeCommand.subcommands.find((s) => s.name === name)!;

  function command(options: Parameters<typeof createTestContext>[0]['options'] = {}) {
    const { ctx: moduleCtx, guild } = setup({}, { channel: false });
    const ctx = createTestContext({
      module: moduleCtx,
      userId: ADMIN,
      options,
      overrides: {
        guild: { ...guild, ownerId: '1' } as never,
        member: {
          id: ADMIN,
          displayName: 'Admin',
          guild,
          displayAvatarURL: () => 'https://cdn/admin.png',
          roles: { highest: { position: 5 } },
        } as unknown as GuildMember,
      },
    });
    return { ctx, moduleCtx };
  }

  it('sets the channel', async () => {
    const channel = {
      id: CHANNEL,
      isTextBased: () => true,
      isThread: () => false,
      permissionsFor: () => ({ has: () => true }),
    } as unknown as GuildBasedChannel;
    const { ctx, moduleCtx } = command({ channel: opt.channel(channel) });
    await sub('channel').execute(ctx);
    expect(moduleCtx.guilds.get(TEST_GUILD_ID)?.welcomeChannelId).toBe(CHANNEL);
  });

  it('refuses a channel the bot cannot write in', async () => {
    const channel = {
      id: CHANNEL,
      isTextBased: () => true,
      isThread: () => false,
      permissionsFor: () => ({ has: () => false }),
    } as unknown as GuildBasedChannel;
    const { ctx, moduleCtx } = command({ channel: opt.channel(channel) });
    await sub('channel').execute(ctx);
    expect(moduleCtx.guilds.get(TEST_GUILD_ID)?.welcomeChannelId).toBeNull();
    expect(replyText(ctx.replies[0])).toMatch(/tidak bisa mengirim/);
  });

  it('saves a custom text and resets it to the default', async () => {
    const saved = command({ jenis: opt.string('perpisahan'), teks: opt.string('Dadah {nama}') });
    await sub('pesan').execute(saved.ctx);
    expect(saved.moduleCtx.settings<WelcomeSettings>(TEST_GUILD_ID).goodbyeText).toBe(
      'Dadah {nama}',
    );

    const reset = createTestContext({
      module: saved.moduleCtx,
      options: { jenis: opt.string('perpisahan') },
    });
    await sub('pesan').execute(reset);
    expect(saved.moduleCtx.settings<WelcomeSettings>(TEST_GUILD_ID).goodbyeText).toBeNull();
    expect(replyText(reset.replies[0])).toMatch(/kembali ke bawaan/);
  });

  it('toggles goodbye and DM', async () => {
    const off = command({ aktif: opt.boolean(false) });
    await sub('perpisahan').execute(off.ctx);
    await sub('dm').execute(
      createTestContext({ module: off.moduleCtx, options: { aktif: opt.boolean(true) } }),
    );
    expect(off.moduleCtx.settings<WelcomeSettings>(TEST_GUILD_ID)).toMatchObject({
      goodbyeEnabled: false,
      dmEnabled: true,
    });
  });

  it('sets the auto-role, refuses staff roles, and turns it off', async () => {
    const plain = {
      id: ROLE,
      managed: false,
      position: 2,
      permissions: new PermissionsBitField(0n),
    };
    const set = command({ role: opt.role(plain as unknown as Role) });
    await sub('autorole').execute(set.ctx);
    expect(set.moduleCtx.settings<WelcomeSettings>(TEST_GUILD_ID).autoRoleId).toBe(ROLE);

    const staff = command({
      role: opt.role({
        ...plain,
        permissions: new PermissionsBitField(PermissionFlagsBits.Administrator),
      } as unknown as Role),
    });
    await sub('autorole').execute(staff.ctx);
    expect(staff.moduleCtx.settings<WelcomeSettings>(TEST_GUILD_ID).autoRoleId).toBeNull();
    expect(replyText(staff.ctx.replies[0])).toMatch(/izin pengelola/);

    const off = createTestContext({ module: set.moduleCtx });
    await sub('autorole').execute(off);
    expect(set.moduleCtx.settings<WelcomeSettings>(TEST_GUILD_ID).autoRoleId).toBeNull();
  });

  it('refuses a role at or above the caller', async () => {
    const high = {
      id: ROLE,
      managed: false,
      position: 5,
      permissions: new PermissionsBitField(0n),
    };
    const { ctx, moduleCtx } = command({ role: opt.role(high as unknown as Role) });
    await sub('autorole').execute(ctx);
    expect(moduleCtx.settings<WelcomeSettings>(TEST_GUILD_ID).autoRoleId).toBeNull();
  });

  it('previews privately and warns that no channel is set', async () => {
    const { ctx } = command();
    await sub('tes').execute(ctx);
    const reply = ctx.replies[0]!;
    expect(reply.ephemeral).toBe(true);
    expect(replyText(reply)).toMatch(/Channel belum diatur/);
  });

  it('shows the settings', async () => {
    const { ctx } = command();
    await sub('lihat').execute(ctx);
    expect(ctx.replies[0]?.ephemeral).toBe(true);
  });
});
