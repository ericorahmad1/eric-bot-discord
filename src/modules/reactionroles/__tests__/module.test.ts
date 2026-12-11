import type { ComponentContext, ModuleContext } from '#core';
import {
  createTestContext,
  createTestModuleContext,
  opt,
  replyText,
  TEST_GUILD_ID,
} from '#core/testing';
import {
  DiscordAPIError,
  PermissionFlagsBits,
  PermissionsBitField,
  RESTJSONErrorCodes,
  type GuildBasedChannel,
  type GuildMember,
  type Role,
} from 'discord.js';
import { describe, expect, it, vi } from 'vitest';
import { rolepanelCommand } from '../commands/rolepanel.js';
import { toggleButton } from '../components.js';
import { events } from '../events.js';
import module from '../index.js';
import { PanelRepository } from '../repository.js';

const CHANNEL = '900000000000000001';
const ADMIN = '900000000000000002';
const MEMBER = '900000000000000003';
const GAMER = '900000000000000011';
const ARTIST = '900000000000000012';
const ADMIN_ROLE = '900000000000000013';

const plainRole = (id: string, position = 2, permissions = 0n) =>
  ({
    id,
    name: `role-${id.slice(-2)}`,
    managed: false,
    position,
    permissions: new PermissionsBitField(permissions),
  }) as unknown as Role;

function world() {
  const moduleCtx = createTestModuleContext(module);
  moduleCtx.guilds.ensure(TEST_GUILD_ID, 'Test Guild', { prefix: '!' });
  let nextMessage = 1;
  const messages = new Map<string, { edit: ReturnType<typeof vi.fn> }>();
  const unknown = () =>
    new DiscordAPIError(
      { code: RESTJSONErrorCodes.UnknownMessage, message: 'Unknown Message' },
      RESTJSONErrorCodes.UnknownMessage,
      404,
      'GET',
      '/x',
      {},
    );
  const channel = {
    id: CHANNEL,
    isTextBased: () => true,
    isThread: () => false,
    permissionsFor: () => ({ has: () => true }),
    send: vi.fn(() => {
      const id = `msg${nextMessage++}`;
      messages.set(id, { edit: vi.fn(() => Promise.resolve()) });
      return Promise.resolve({ id });
    }),
    messages: {
      fetch: vi.fn((id: string) => {
        const message = messages.get(id);
        return message ? Promise.resolve(message) : Promise.reject(unknown());
      }),
      delete: vi.fn((id: string) => {
        messages.delete(id);
        return Promise.resolve();
      }),
    },
  };
  const roles = new Map<string, Role>([
    [GAMER, plainRole(GAMER)],
    [ARTIST, plainRole(ARTIST)],
    [ADMIN_ROLE, plainRole(ADMIN_ROLE, 3, PermissionFlagsBits.Administrator)],
  ]);
  const guild = {
    id: TEST_GUILD_ID,
    ownerId: '1',
    channels: { cache: new Map([[CHANNEL, channel]]) },
    roles: { cache: roles },
    members: {
      me: {
        roles: { highest: { position: 10 } },
        permissions: new PermissionsBitField(PermissionFlagsBits.ManageRoles),
      },
    },
  };
  const command = (sub: string, options: Parameters<typeof createTestContext>[0]['options']) => {
    const ctx = createTestContext({
      module: moduleCtx,
      userId: ADMIN,
      options,
      overrides: {
        guild: guild as never,
        member: { id: ADMIN, roles: { highest: { position: 5 } } } as unknown as GuildMember,
      },
    });
    return rolepanelCommand.subcommands
      .find((s) => s.name === sub)!
      .execute(ctx)
      .then(() => ctx);
  };
  return { moduleCtx, guild, channel, messages, command, repo: new PanelRepository(moduleCtx.db) };
}

const textChannel = (w: ReturnType<typeof world>) =>
  opt.channel(w.channel as unknown as GuildBasedChannel);

async function panelWith(w: ReturnType<typeof world>, mode: 'bebas' | 'satu', roleIds: string[]) {
  await w.command('buat', {
    channel: textChannel(w),
    judul: opt.string('Game'),
    mode: opt.string(mode),
  });
  for (const id of roleIds) {
    await w.command('tambah', {
      panel: opt.integer(1),
      role: opt.role(w.guild.roles.cache.get(id)!),
    });
  }
  return w.repo.byNumber(TEST_GUILD_ID, 1)!;
}

describe('/rolepanel', () => {
  it('creates a panel and posts its message', async () => {
    const w = world();
    const ctx = await w.command('buat', {
      channel: textChannel(w),
      judul: opt.string('Game'),
      keterangan: opt.string('Pilih\\ngame'),
    });
    const panel = w.repo.byNumber(TEST_GUILD_ID, 1)!;
    expect(panel).toMatchObject({ messageId: 'msg1', mode: 'multi', description: 'Pilih\ngame' });
    expect(replyText(ctx.replies[0])).toMatch(/Panel \*\*#1\*\* \(bebas\)/);
  });

  it('refuses a channel the bot cannot post in and keeps nothing', async () => {
    const w = world();
    w.channel.permissionsFor = () => ({ has: () => false });
    const ctx = await w.command('buat', { channel: textChannel(w), judul: opt.string('Game') });
    expect(w.repo.forGuild(TEST_GUILD_ID)).toEqual([]);
    expect(replyText(ctx.replies[0])).toMatch(/tidak bisa mengirim/);
  });

  it('adds roles and edits the panel message', async () => {
    const w = world();
    const panel = await panelWith(w, 'bebas', [GAMER]);
    const ctx = await w.command('tambah', {
      panel: opt.integer(1),
      role: opt.role(w.guild.roles.cache.get(ARTIST)!),
      label: opt.string('Seniman'),
      emoji: opt.string('🎨'),
    });
    expect(w.repo.buttons(panel.id).map((b) => [b.roleId, b.label, b.emoji])).toEqual([
      [GAMER, 'role-11', null],
      [ARTIST, 'Seniman', '🎨'],
    ]);
    expect(w.messages.get('msg1')!.edit).toHaveBeenCalledTimes(2);
    expect(replyText(ctx.replies[0])).toMatch(/ditambahkan ke panel #1\.$/);
  });

  it('reposts the panel when its message was deleted', async () => {
    const w = world();
    await panelWith(w, 'bebas', []);
    w.messages.clear();
    const ctx = await w.command('tambah', {
      panel: opt.integer(1),
      role: opt.role(w.guild.roles.cache.get(GAMER)!),
    });
    expect(w.repo.byNumber(TEST_GUILD_ID, 1)!.messageId).toBe('msg2');
    expect(replyText(ctx.replies[0])).toMatch(/Pesan panel dikirim/);
  });

  it.each<[string, { role: string; emoji?: string; panel?: number }, RegExp]>([
    ['a staff role', { role: ADMIN_ROLE }, /izin pengelola/],
    ['a bad emoji', { role: GAMER, emoji: 'abc' }, /Emoji tidak dikenali/],
    ['an unknown panel', { role: GAMER, panel: 9 }, /Panel #9 tidak ada/],
  ])('refuses %s', async (_, input, message) => {
    const w = world();
    const panel = await panelWith(w, 'bebas', []);
    const ctx = await w.command('tambah', {
      panel: opt.integer(input.panel ?? 1),
      role: opt.role(w.guild.roles.cache.get(input.role)!),
      ...(input.emoji ? { emoji: opt.string(input.emoji) } : {}),
    });
    expect(w.repo.buttons(panel.id)).toEqual([]);
    expect(replyText(ctx.replies[0])).toMatch(message);
  });

  it('refuses a role twice and a 26th button', async () => {
    const w = world();
    const panel = await panelWith(w, 'bebas', [GAMER]);
    const twice = await w.command('tambah', {
      panel: opt.integer(1),
      role: opt.role(w.guild.roles.cache.get(GAMER)!),
    });
    expect(replyText(twice.replies[0])).toMatch(/sudah ada/);

    for (let i = 0; i < 24; i++) {
      w.repo.addButton(panel.id, { roleId: `filler${i}`, label: 'x', emoji: null });
    }
    const full = await w.command('tambah', {
      panel: opt.integer(1),
      role: opt.role(w.guild.roles.cache.get(ARTIST)!),
    });
    expect(replyText(full.replies[0])).toMatch(/maksimal 25/);
  });

  it('removes a role, then the whole panel with its message', async () => {
    const w = world();
    const panel = await panelWith(w, 'bebas', [GAMER, ARTIST]);
    await w.command('hapus-role', {
      panel: opt.integer(1),
      role: opt.role(w.guild.roles.cache.get(GAMER)!),
    });
    expect(w.repo.buttons(panel.id).map((b) => b.roleId)).toEqual([ARTIST]);

    await w.command('hapus', { panel: opt.integer(1) });
    expect(w.channel.messages.delete).toHaveBeenCalledWith('msg1');
    expect(w.repo.forGuild(TEST_GUILD_ID)).toEqual([]);
  });

  it('lists panels', async () => {
    const w = world();
    await panelWith(w, 'satu', [GAMER]);
    const ctx = await w.command('lihat', {});
    const embed = (
      ctx.replies[0]!.payload as {
        embeds: { toJSON(): { fields?: { name: string; value: string }[] } }[];
      }
    ).embeds[0]!.toJSON();
    expect(embed.fields?.[0]?.name).toBe('#1 · Game');
    expect(embed.fields?.[0]?.value).toContain('pilih satu');
  });
});

function click(w: ReturnType<typeof world>, panelId: number, roleId: string, has: string[] = []) {
  const cache = new Map(has.map((id) => [id, w.guild.roles.cache.get(id)]));
  const add = vi.fn(() => Promise.resolve());
  const remove = vi.fn(() => Promise.resolve());
  const reply = vi.fn(() => Promise.resolve());
  const interaction = {
    guildId: TEST_GUILD_ID,
    guild: w.guild,
    member: { id: MEMBER, roles: { cache, add, remove } },
    reply,
  };
  const ctx = {
    interaction,
    module: w.moduleCtx,
    guildConfig: w.moduleCtx.guilds.get(TEST_GUILD_ID)!,
    data: [String(panelId), roleId],
  } as unknown as ComponentContext;
  return toggleButton.handle(ctx).then(() => ({ add, remove, reply }));
}

const replyOf = (reply: ReturnType<typeof vi.fn>) =>
  (
    reply.mock.calls[0]![0] as { embeds: { toJSON(): { description?: string } }[] }
  ).embeds[0]!.toJSON().description ?? '';

describe('role button', () => {
  it('gives the role, then takes it back', async () => {
    const w = world();
    const panel = await panelWith(w, 'bebas', [GAMER, ARTIST]);
    const first = await click(w, panel.id, GAMER, [ARTIST]);
    expect(first.add).toHaveBeenCalledOnce();
    expect(first.remove).not.toHaveBeenCalled();
    expect(replyOf(first.reply)).toMatch(/sekarang punya role/);

    const second = await click(w, panel.id, GAMER, [GAMER]);
    expect(second.remove).toHaveBeenCalledOnce();
    expect(replyOf(second.reply)).toMatch(/dilepas/);
  });

  it('in "pilih satu" mode releases the other panel roles', async () => {
    const w = world();
    const panel = await panelWith(w, 'satu', [GAMER, ARTIST]);
    const result = await click(w, panel.id, GAMER, [ARTIST]);
    expect(result.remove).toHaveBeenCalledWith([ARTIST], expect.any(String));
    expect(result.add).toHaveBeenCalledOnce();
    expect(replyOf(result.reply)).toMatch(/Dilepas: <@&/);
  });

  it('refuses a button that is no longer on the panel', async () => {
    const w = world();
    const panel = await panelWith(w, 'bebas', [GAMER]);
    w.repo.removeButton(panel.id, GAMER);
    const result = await click(w, panel.id, GAMER);
    expect(result.add).not.toHaveBeenCalled();
    expect(replyOf(result.reply)).toMatch(/tidak berlaku/);
  });

  it('refuses a role that became a staff role since', async () => {
    const w = world();
    const panel = await panelWith(w, 'bebas', [GAMER]);
    w.guild.roles.cache.set(GAMER, plainRole(GAMER, 2, PermissionFlagsBits.BanMembers));
    const result = await click(w, panel.id, GAMER);
    expect(result.add).not.toHaveBeenCalled();
    expect(replyOf(result.reply)).toMatch(/tidak bisa memberikan/);
  });
});

describe('events', () => {
  const run = (event: string, ctx: ModuleContext, ...args: unknown[]) =>
    (events.find((e) => e.event === event)!.handle as (...a: unknown[]) => Promise<void>)(
      ctx,
      ...args,
    );

  it('a deleted role leaves every panel, which is redrawn', async () => {
    const w = world();
    const panel = await panelWith(w, 'bebas', [GAMER, ARTIST]);
    const edits = w.messages.get('msg1')!.edit.mock.calls.length;
    await run('roleDelete', w.moduleCtx, { id: GAMER, guild: w.guild });
    expect(w.repo.buttons(panel.id).map((b) => b.roleId)).toEqual([ARTIST]);
    expect(w.messages.get('msg1')!.edit.mock.calls.length).toBe(edits + 1);
  });

  it('a deleted channel takes its panels with it', async () => {
    const w = world();
    await panelWith(w, 'bebas', [GAMER]);
    await run('channelDelete', w.moduleCtx, {
      id: CHANNEL,
      guild: w.guild,
      isDMBased: () => false,
    });
    expect(w.repo.forGuild(TEST_GUILD_ID)).toEqual([]);
  });
});
