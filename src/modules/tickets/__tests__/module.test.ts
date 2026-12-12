import type { AccessLevel, BotSubcommand, ComponentContext, ModuleContext } from '#core';
import {
  createTestContext,
  createTestModuleContext,
  opt,
  replyText,
  TEST_GUILD_ID,
} from '#core/testing';
import {
  ChannelType,
  Collection,
  DiscordAPIError,
  PermissionFlagsBits,
  type GuildBasedChannel,
  type GuildMember,
  type Role,
  type User,
} from 'discord.js';
import { describe, expect, it, vi, type Mock } from 'vitest';
import { tiketCommand } from '../commands/tiket.js';
import { closeButton, openButton } from '../components.js';
import { events } from '../events.js';
import module from '../index.js';
import { TicketsRepository } from '../repository.js';
import type { TicketsSettings } from '../settings.js';
import { openTicket } from '../threads.js';

const G = TEST_GUILD_ID;
const STAFF = 'staff-role';
const MODS = 'mod-role';

type Fn = ReturnType<typeof vi.fn>;

interface FakeThread {
  id: string;
  name: string;
  archived: boolean;
  locked: boolean;
  parent: FakeChannel;
  isThread: () => true;
  members: { add: Fn };
  send: Fn;
  delete: Fn;
  setArchived: Fn;
  edit: Fn;
}

interface FakeChannel {
  id: string;
  type: ChannelType;
  guild: FakeGuild;
  allowed: Set<bigint>;
  everyoneAllowed: Set<bigint>;
  viewers: Set<string> | null;
  isThread: () => false;
  isTextBased: () => true;
  permissionsFor: (who: { id: string }) => { has: (p: bigint) => boolean };
  threads: { create: Mock<(input: { name: string }) => Promise<unknown>> };
  send: Fn;
  messages: { delete: Fn };
}

interface FakeGuild {
  id: string;
  members: { me: { id: string } };
  roles: { everyone: { id: string } };
  channels: { cache: Collection<string, FakeChannel> };
}

const ALL = [
  PermissionFlagsBits.ViewChannel,
  PermissionFlagsBits.SendMessages,
  PermissionFlagsBits.EmbedLinks,
  PermissionFlagsBits.CreatePrivateThreads,
  PermissionFlagsBits.SendMessagesInThreads,
  PermissionFlagsBits.ManageThreads,
];

function world(options: { configured?: boolean; staffRoleId?: string | null } = {}) {
  const guild: FakeGuild = {
    id: G,
    members: { me: { id: 'bot' } },
    roles: { everyone: { id: G } },
    channels: { cache: new Collection() },
  };
  const threads = new Map<string, FakeThread>();
  let nextThread = 0;
  let nextMessage = 0;

  const channel = (id: string, type = ChannelType.GuildText): FakeChannel => {
    const made: FakeChannel = {
      id,
      type,
      guild,
      allowed: new Set(ALL),
      everyoneAllowed: new Set([PermissionFlagsBits.SendMessagesInThreads]),
      viewers: null,
      isThread: () => false,
      isTextBased: () => true,
      permissionsFor: (who) => ({
        has: (p) =>
          who.id === 'bot'
            ? made.allowed.has(p)
            : who.id === G
              ? made.everyoneAllowed.has(p)
              : (made.viewers?.has(who.id) ?? true),
      }),
      threads: { create: vi.fn<(input: { name: string }) => Promise<unknown>>() },
      send: vi.fn(() => Promise.resolve({ id: `msg${++nextMessage}` })),
      messages: { delete: vi.fn(() => Promise.resolve()) },
    };
    made.threads.create.mockImplementation((input: { name: string }) => {
      const id = `thread${++nextThread}`;
      const thread: FakeThread = {
        id,
        name: input.name,
        archived: false,
        locked: false,
        parent: made,
        isThread: () => true,
        members: { add: vi.fn(() => Promise.resolve()) },
        send: vi.fn(() => Promise.resolve()),
        delete: vi.fn(() => {
          threads.delete(id);
          return Promise.resolve();
        }),
        setArchived: vi.fn((archived: boolean) => {
          thread.archived = archived;
          return Promise.resolve();
        }),
        edit: vi.fn((patch: { locked: boolean; archived: boolean }) => {
          Object.assign(thread, patch);
          return Promise.resolve();
        }),
      };
      threads.set(id, thread);
      return Promise.resolve(thread);
    });
    guild.channels.cache.set(id, made);
    return made;
  };

  const member = (id: string, roles: string[] = []) =>
    ({
      id,
      displayName: id.charAt(0).toUpperCase() + id.slice(1),
      user: { id, username: id, bot: false },
      guild,
      roles: { cache: new Map(roles.map((r) => [r, {}])) },
    }) as unknown as GuildMember;

  const base = createTestModuleContext(module);
  base.guilds.ensure(G, 'Test Guild', { prefix: '!' });
  base.guilds.update(G, { modRoleId: MODS });
  const unknownChannel = () =>
    new DiscordAPIError(
      { message: 'Unknown Channel', code: 10003 },
      10003,
      404,
      'GET',
      '/channels/x',
      {},
    );
  const ctx = {
    ...base,
    client: {
      channels: {
        fetch: vi.fn((id: string) => {
          const thread = threads.get(id);
          return thread ? Promise.resolve(thread) : Promise.reject(unknownChannel());
        }),
      },
    },
  } as unknown as ModuleContext;

  const tickets = channel('tickets');
  if (options.configured ?? true) {
    base.saveSettings(G, {
      channelId: 'tickets',
      panelMessageId: null,
      staffRoleId: options.staffRoleId === undefined ? STAFF : options.staffRoleId,
    });
  }
  const guildConfig = base.guilds.get(G)!;
  return {
    ctx,
    base,
    guild,
    guildConfig,
    tickets,
    threads,
    channel,
    member,
    repo: new TicketsRepository(base.db),
    settings: () => base.settings<TicketsSettings>(G),
  };
}

type World = ReturnType<typeof world>;

const sub = (name: string): BotSubcommand => tiketCommand.subcommands.find((s) => s.name === name)!;

function run(
  w: World,
  name: string,
  by: GuildMember,
  input: {
    channel?: object | null;
    options?: Parameters<typeof createTestContext>[0]['options'];
    access?: AccessLevel;
  } = {},
) {
  const ctx = createTestContext({
    module: w.ctx,
    userId: by.id,
    access: input.access,
    options: input.options,
    guildConfig: { modRoleId: MODS },
    overrides: {
      guild: w.guild as never,
      member: by,
      user: by.user,
      channel: (input.channel ?? null) as never,
    },
  });
  return sub(name)
    .execute(ctx)
    .then(() => ctx);
}

async function opened(w: World, by: GuildMember) {
  const result = await openTicket(w.ctx, by, w.guildConfig, null);
  if (!result.ok) throw new Error(result.message);
  return w.threads.get(result.threadId)!;
}

describe('openTicket', () => {
  it('makes a private thread with the opener in it and pings only them and staff', async () => {
    const w = world();
    const rin = w.member('rin');
    const result = await openTicket(w.ctx, rin, w.guildConfig, 'Akun saya kena timeout');
    expect(result).toEqual({ ok: true, threadId: 'thread1', existed: false });
    expect(w.tickets.threads.create).toHaveBeenCalledWith(
      expect.objectContaining({
        name: '🎫 0001 · Rin',
        type: ChannelType.PrivateThread,
        invitable: false,
      }),
    );
    const thread = w.threads.get('thread1')!;
    expect(thread.members.add).toHaveBeenCalledWith('rin');
    const message = thread.send.mock.calls[0]![0] as {
      content: string;
      allowedMentions: object;
      embeds: { toJSON(): { fields?: { value: string }[] } }[];
    };
    expect(message.content).toBe(`<@rin> <@&${STAFF}>`);
    expect(message.allowedMentions).toEqual({ parse: [], users: ['rin'], roles: [STAFF] });
    expect(message.embeds[0]!.toJSON().fields?.[0]?.value).toBe('Akun saya kena timeout');
    expect(w.repo.byThread('thread1')).toMatchObject({ openerId: 'rin', status: 'open' });
  });

  it('falls back to the mod role, and pings no role when there is none', async () => {
    const w = world({ staffRoleId: null });
    const thread = await opened(w, w.member('rin'));
    expect((thread.send.mock.calls[0]![0] as { content: string }).content).toBe(
      `<@rin> <@&${MODS}>`,
    );

    const bare = world({ staffRoleId: null });
    const config = { ...bare.guildConfig, modRoleId: null };
    const result = await openTicket(bare.ctx, bare.member('rin'), config, null);
    if (!result.ok) throw new Error(result.message);
    const message = bare.threads.get(result.threadId)!.send.mock.calls[0]![0] as {
      content: string;
      allowedMentions: object;
    };
    expect(message.content).toBe('<@rin>');
    expect(message.allowedMentions).toEqual({ parse: [], users: ['rin'], roles: [] });
  });

  it('sends a member with an open ticket back to it', async () => {
    const w = world();
    const rin = w.member('rin');
    await opened(w, rin);
    expect(await openTicket(w.ctx, rin, w.guildConfig, null)).toEqual({
      ok: true,
      threadId: 'thread1',
      existed: true,
    });
    expect(w.tickets.threads.create).toHaveBeenCalledTimes(1);
  });

  it('unarchives a ticket that went quiet, and replaces one that is gone', async () => {
    const w = world();
    const rin = w.member('rin');
    const thread = await opened(w, rin);
    thread.archived = true;
    expect(await openTicket(w.ctx, rin, w.guildConfig, null)).toMatchObject({ existed: true });
    expect(thread.setArchived).toHaveBeenCalledWith(false, expect.any(String));

    w.threads.delete(thread.id);
    expect(await openTicket(w.ctx, rin, w.guildConfig, null)).toMatchObject({
      threadId: 'thread2',
      existed: false,
    });
    expect(w.repo.byThread('thread1')).toMatchObject({ status: 'closed', closedBy: null });
    expect(w.repo.byThread('thread2')).toMatchObject({ number: 2 });
  });

  it('treats a thread locked by staff by hand as closed', async () => {
    const w = world();
    const rin = w.member('rin');
    const thread = await opened(w, rin);
    thread.archived = true;
    thread.locked = true;
    expect(await openTicket(w.ctx, rin, w.guildConfig, null)).toMatchObject({ existed: false });
  });

  it('explains when tickets are off or the bot lacks permissions', async () => {
    const off = world({ configured: false });
    expect(await openTicket(off.ctx, off.member('rin'), off.guildConfig, null)).toMatchObject({
      ok: false,
      message: expect.stringContaining('/tiket channel') as unknown,
    });

    const w = world();
    w.tickets.allowed.delete(PermissionFlagsBits.CreatePrivateThreads);
    expect(await openTicket(w.ctx, w.member('rin'), w.guildConfig, null)).toMatchObject({
      ok: false,
    });
    expect(w.tickets.threads.create).not.toHaveBeenCalled();
  });

  it('cleans up when the thread cannot be set up', async () => {
    const w = world();
    w.tickets.threads.create.mockRejectedValueOnce(new Error('Missing Access'));
    expect(await openTicket(w.ctx, w.member('rin'), w.guildConfig, null)).toMatchObject({
      ok: false,
    });

    const thread = await opened(w, w.member('rin'));
    expect(thread.name).toBe('🎫 0001 · Rin');

    const budi = w.member('budi');
    w.tickets.threads.create.mockImplementationOnce(() =>
      Promise.resolve({
        id: 'broken',
        members: { add: vi.fn(() => Promise.reject(new Error('Missing Access'))) },
        delete: vi.fn(() => Promise.resolve()),
      }),
    );
    expect(await openTicket(w.ctx, budi, w.guildConfig, null)).toMatchObject({ ok: false });
    expect(w.repo.openFor(G, 'budi')).toBeNull();
  });
});

describe('/tiket buka', () => {
  it('replies privately with a link to the ticket', async () => {
    const w = world();
    const ctx = await run(w, 'buka', w.member('rin'), { options: { alasan: opt.string(' ') } });
    expect(ctx.deferred).toBe(true);
    expect(ctx.replies[0]?.ephemeral).toBe(true);
    expect(replyText(ctx.replies[0])).toContain('<#thread1>');
    const message = w.threads.get('thread1')!.send.mock.calls[0]![0] as {
      embeds: { toJSON(): { fields?: unknown[] } }[];
    };
    expect(message.embeds[0]!.toJSON().fields).toBeUndefined();
  });
});

describe('/tiket tutup', () => {
  it('lets the opener close it: locked, archived, recorded', async () => {
    const w = world();
    const rin = w.member('rin');
    const thread = await opened(w, rin);
    const ctx = await run(w, 'tutup', rin, {
      channel: thread,
      options: { alasan: opt.string('Sudah beres') },
    });
    expect(ctx.replies[0]?.ephemeral).toBe(false);
    expect(replyText(ctx.replies[0])).toContain('<@rin>');
    expect(thread.edit).toHaveBeenCalledWith(
      expect.objectContaining({ locked: true, archived: true }),
    );
    expect(w.repo.byThread(thread.id)).toMatchObject({ status: 'closed', closedBy: 'rin' });
  });

  it('lets staff close it, but not other members', async () => {
    const w = world();
    const thread = await opened(w, w.member('rin'));
    const denied = await run(w, 'tutup', w.member('budi'), { channel: thread });
    expect(replyText(denied.replies[0])).toContain('Hanya pembuat tiket dan staff');
    expect(thread.edit).not.toHaveBeenCalled();

    await run(w, 'tutup', w.member('sari', [STAFF]), { channel: thread });
    expect(w.repo.byThread(thread.id)).toMatchObject({ status: 'closed', closedBy: 'sari' });

    const again = await run(w, 'tutup', w.member('sari', [STAFF]), { channel: thread });
    expect(replyText(again.replies[0])).toContain('sudah ditutup');
  });

  it('lets mods close it', async () => {
    const w = world();
    const thread = await opened(w, w.member('rin'));
    await run(w, 'tutup', w.member('dewi'), { channel: thread, access: 'mod' });
    expect(w.repo.byThread(thread.id)?.status).toBe('closed');
  });

  it('works only inside a ticket thread', async () => {
    const w = world();
    const ctx = await run(w, 'tutup', w.member('rin'), { channel: w.tickets });
    expect(replyText(ctx.replies[0])).toContain('di dalam thread tiket');
  });
});

describe('close button', () => {
  function click(w: World, thread: FakeThread, by: GuildMember, access: AccessLevel = 'everyone') {
    const reply = vi.fn(() => Promise.resolve());
    const ctx = {
      interaction: { member: by, user: by.user, channel: thread, reply },
      module: w.ctx,
      guildConfig: w.guildConfig,
      data: ['1'],
      canUse: (level: AccessLevel) => level === 'everyone' || access !== 'everyone',
    } as unknown as ComponentContext;
    return closeButton.handle(ctx).then(() => reply);
  }

  it('closes for the opener and mods, not for others', async () => {
    const w = world();
    const thread = await opened(w, w.member('rin'));
    const denied = await click(w, thread, w.member('budi'));
    expect(JSON.stringify(denied.mock.calls)).toContain('Hanya pembuat tiket');
    await click(w, thread, w.member('dewi'), 'mod');
    expect(thread.edit).toHaveBeenCalledOnce();
    expect(w.repo.byThread(thread.id)).toMatchObject({ closedBy: 'dewi' });
  });
});

describe('open button', () => {
  it('opens a ticket and answers privately', async () => {
    const w = world();
    const deferReply = vi.fn(() => Promise.resolve());
    const editReply = vi.fn(() => Promise.resolve());
    await openButton.handle({
      interaction: { member: w.member('rin'), deferReply, editReply },
      module: w.ctx,
      guildConfig: w.guildConfig,
      data: [],
      canUse: () => false,
    } as unknown as ComponentContext);
    expect(deferReply).toHaveBeenCalledWith({ flags: 64 });
    expect(JSON.stringify(editReply.mock.calls)).toContain('<#thread1>');
  });
});

describe('/tiket tambah', () => {
  const user = (id: string) => ({ id, bot: false }) as unknown as User;

  it('adds a member who can see the ticket channel', async () => {
    const w = world();
    const thread = await opened(w, w.member('rin'));
    const budi = w.member('budi');
    await run(w, 'tambah', w.member('rin'), {
      channel: thread,
      options: { member: opt.user(user('budi'), budi) },
    });
    expect(thread.members.add).toHaveBeenLastCalledWith('budi');

    w.tickets.viewers = new Set();
    const ctx = await run(w, 'tambah', w.member('rin'), {
      channel: thread,
      options: { member: opt.user(user('budi'), budi) },
    });
    expect(replyText(ctx.replies[0])).toContain('tidak bisa melihat');
  });
});

describe('/tiket channel, staff, lihat', () => {
  const asChannel = (c: FakeChannel) => c as unknown as GuildBasedChannel;

  it('posts the panel, replaces the old one, and can switch off', async () => {
    const w = world({ configured: false });
    const admin = w.member('admin');
    await run(w, 'channel', admin, { options: { channel: opt.channel(asChannel(w.tickets)) } });
    const panel = w.tickets.send.mock.calls[0]![0] as { components: { toJSON(): unknown }[] };
    expect(JSON.stringify(panel.components[0]!.toJSON())).toContain('tickets:open');
    expect(w.settings()).toMatchObject({ channelId: 'tickets', panelMessageId: 'msg1' });

    const other = w.channel('bantuan');
    await run(w, 'channel', admin, { options: { channel: opt.channel(asChannel(other)) } });
    expect(w.tickets.messages.delete).toHaveBeenCalledWith('msg1');
    expect(w.settings()).toMatchObject({ channelId: 'bantuan', panelMessageId: 'msg2' });

    await run(w, 'channel', admin);
    expect(other.messages.delete).toHaveBeenCalledWith('msg2');
    expect(w.settings()).toMatchObject({ channelId: null, panelMessageId: null });
  });

  it('refuses unsuitable channels and warns when members cannot write in threads', async () => {
    const w = world({ configured: false });
    const admin = w.member('admin');
    const forum = w.channel('forum', ChannelType.GuildForum);
    const bad = await run(w, 'channel', admin, {
      options: { channel: opt.channel(asChannel(forum)) },
    });
    expect(replyText(bad.replies[0])).toContain('text channel');

    w.tickets.allowed.delete(PermissionFlagsBits.ManageThreads);
    const missing = await run(w, 'channel', admin, {
      options: { channel: opt.channel(asChannel(w.tickets)) },
    });
    expect(replyText(missing.replies[0])).toContain('Manage Threads');
    expect(w.tickets.send).not.toHaveBeenCalled();

    w.tickets.allowed.add(PermissionFlagsBits.ManageThreads);
    w.tickets.everyoneAllowed.clear();
    const warned = await run(w, 'channel', admin, {
      options: { channel: opt.channel(asChannel(w.tickets)) },
    });
    expect(replyText(warned.replies[0])).toContain('Send Messages in Threads');
  });

  it('sets the staff role and lists open tickets', async () => {
    const w = world({ staffRoleId: null });
    await opened(w, w.member('rin'));
    const role = { id: 'helpers' } as unknown as Role;
    await run(w, 'staff', w.member('admin'), { options: { role: opt.role(role) } });
    expect(w.settings().staffRoleId).toBe('helpers');
    const everyone = await run(w, 'staff', w.member('admin'), {
      options: { role: opt.role({ id: G } as unknown as Role) },
    });
    expect(replyText(everyone.replies[0])).toContain('@everyone');

    const ctx = await run(w, 'lihat', w.member('admin'));
    const embed = (
      ctx.replies[0]!.payload as { embeds: { toJSON(): { fields: { value: string }[] } }[] }
    ).embeds[0]!.toJSON();
    expect(embed.fields[1]!.value).toBe('<@&helpers>');
    expect(embed.fields[2]!.value).toBe('#1 · <#thread1> · <@rin>');
  });

  it('gives the right access levels', () => {
    expect(sub('buka').access).toBeUndefined();
    expect(sub('lihat').access).toBe('mod');
    expect(sub('channel').access).toBe('admin');
    expect(sub('staff').access).toBe('admin');
  });
});

describe('events', () => {
  const handler = (name: string) => events.find((e) => e.event === name)!;

  it('closes a ticket whose thread was deleted', async () => {
    const w = world();
    const rin = w.member('rin');
    const thread = await opened(w, rin);
    await (handler('threadDelete').handle as (...a: unknown[]) => unknown)(w.ctx, thread);
    expect(w.repo.byThread(thread.id)?.status).toBe('closed');
  });

  it('switches tickets off when their channel is deleted', async () => {
    const w = world();
    const deleted = { id: 'tickets', guild: w.guild, isDMBased: () => false };
    await (handler('channelDelete').handle as (...a: unknown[]) => unknown)(w.ctx, deleted);
    expect(w.settings().channelId).toBeNull();
  });
});
