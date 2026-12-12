import type { AccessLevel, BotSubcommand, ComponentContext } from '#core';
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
  PermissionFlagsBits,
  type GuildBasedChannel,
  type Message,
} from 'discord.js';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { codehelperCommand } from '../commands/codehelper.js';
import { dismissButton, threadButton } from '../components.js';
import module from '../index.js';
import { SUGGESTION_TTL_MS } from '../service.js';
import type { CodeHelperSettings } from '../settings.js';
import { clearTimers, suggest } from '../suggest.js';

const G = TEST_GUILD_ID;
const BOT = 'bot';
const code = (lines: number) =>
  '```ts\n' + Array.from({ length: lines }, (_, i) => `x${i}`).join('\n') + '\n```';

afterEach(() => {
  clearTimers();
  vi.useRealTimers();
});

function world() {
  const base = createTestModuleContext(module);
  base.guilds.ensure(G, 'Test Guild', { prefix: '!' });
  const ctx = base;
  const channels = new Collection<string, object>();
  const guild = { id: G, members: { me: { id: BOT } }, channels: { cache: channels } };

  const channel = (id: string, type = ChannelType.GuildText) => {
    const allowed = new Set<bigint>([
      PermissionFlagsBits.ViewChannel,
      PermissionFlagsBits.SendMessages,
      PermissionFlagsBits.EmbedLinks,
      PermissionFlagsBits.CreatePublicThreads,
      PermissionFlagsBits.SendMessagesInThreads,
    ]);
    const made = {
      id,
      type,
      guild,
      allowed,
      permissionsFor: () => ({ has: (p: bigint) => allowed.has(p) }),
      messages: { fetch: vi.fn<(id: string) => Promise<unknown>>() },
    };
    channels.set(id, made);
    return made;
  };

  const message = (content: string, options: { channel?: ReturnType<typeof channel> } = {}) => {
    const sent = { delete: vi.fn(() => Promise.resolve()) };
    const thread = { id: 'thread1', send: vi.fn(() => Promise.resolve()) };
    const made = {
      id: 'msg1',
      content,
      guildId: G,
      webhookId: null,
      inGuild: () => true,
      author: { id: 'rin', username: 'rin', bot: false },
      member: { displayName: 'Rin' },
      client: { user: { id: BOT } },
      channel: options.channel ?? channel('code'),
      thread: null as { id: string } | null,
      reply: vi.fn((_options: unknown) => Promise.resolve(sent)),
      startThread: vi.fn(() => Promise.resolve(thread)),
    };
    return { message: made, sent, thread, asMessage: made as unknown as Message };
  };

  return {
    ctx,
    base,
    guild,
    channel,
    message,
    settings: () => base.settings<CodeHelperSettings>(G),
  };
}

describe('suggest', () => {
  it('offers a thread for a long code block, without pinging', async () => {
    const w = world();
    const m = w.message(`Kenapa error?\n${code(25)}`);
    await suggest(w.ctx, m.asMessage);
    expect(m.message.reply).toHaveBeenCalledOnce();
    const payload = m.message.reply.mock.calls[0]![0] as {
      allowedMentions: object;
      components: { toJSON(): unknown }[];
    };
    expect(payload.allowedMentions).toEqual({ parse: [], repliedUser: false });
    const json = JSON.stringify(payload.components[0]!.toJSON());
    expect(json).toContain('codehelper:thread:msg1:rin');
    expect(json).toContain('codehelper:dismiss:rin');
  });

  it('stays quiet for short code, bots, commands and unsuitable channels', async () => {
    const w = world();
    const cases = [
      w.message(code(24)),
      w.message(`!ask ${code(40)}`),
      w.message(`<@${BOT}> ${code(40)}`),
      w.message(code(40), { channel: w.channel('forum', ChannelType.GuildForum) }),
    ];
    const bot = w.message(code(40));
    bot.message.author.bot = true;
    cases.push(bot);
    for (const c of cases) await suggest(w.ctx, c.asMessage);
    for (const c of cases) expect(c.message.reply).not.toHaveBeenCalled();
  });

  it('follows the line setting, the channel list and missing permissions', async () => {
    const w = world();
    w.base.saveSettings(G, { minLines: 10, channelIds: ['code'] });
    const short = w.message(code(12));
    await suggest(w.ctx, short.asMessage);
    expect(short.message.reply).toHaveBeenCalled();

    const elsewhere = w.message(code(40), { channel: w.channel('general') });
    await suggest(w.ctx, elsewhere.asMessage);
    expect(elsewhere.message.reply).not.toHaveBeenCalled();

    const w2 = world();
    const locked = w2.channel('code');
    locked.allowed.delete(PermissionFlagsBits.CreatePublicThreads);
    const m = w2.message(code(40), { channel: locked });
    await suggest(w2.ctx, m.asMessage);
    expect(m.message.reply).not.toHaveBeenCalled();
  });

  it('suggests once per member per channel, and removes an ignored suggestion later', async () => {
    vi.useFakeTimers();
    const w = world();
    const channel = w.channel('code');
    const first = w.message(code(30), { channel });
    const second = w.message(code(30), { channel });
    await suggest(w.ctx, first.asMessage);
    await suggest(w.ctx, second.asMessage);
    expect(second.message.reply).not.toHaveBeenCalled();
    vi.advanceTimersByTime(SUGGESTION_TTL_MS);
    expect(first.sent.delete).toHaveBeenCalled();
  });
});

function click(
  handler: typeof threadButton,
  data: string[],
  options: { userId?: string; access?: AccessLevel; channel?: object | null } = {},
) {
  const reply = vi.fn(() => Promise.resolve());
  const deferUpdate = vi.fn(() => Promise.resolve());
  const suggestion = { delete: vi.fn(() => Promise.resolve()) };
  const ctx = {
    interaction: {
      user: { id: options.userId ?? 'rin' },
      channel: options.channel ?? null,
      message: suggestion,
      reply,
      deferUpdate,
    },
    data,
    canUse: (level: AccessLevel) =>
      level === 'everyone' || (options.access ?? 'everyone') !== 'everyone',
  } as unknown as ComponentContext;
  return handler.handle(ctx).then(() => ({ reply, deferUpdate, suggestion }));
}

describe('thread button', () => {
  it('starts a thread on the code, pings only its author there, and removes the suggestion', async () => {
    const w = world();
    const m = w.message(`Kenapa error?\n${code(30)}`);
    m.message.channel.messages.fetch.mockResolvedValue(m.message);
    const r = await click(threadButton, ['msg1', 'rin'], { channel: m.message.channel });
    expect(m.message.startThread).toHaveBeenCalledWith(
      expect.objectContaining({ name: '💻 Kenapa error?' }),
    );
    expect(m.thread.send).toHaveBeenCalledWith(
      expect.objectContaining({ allowedMentions: { parse: [], users: ['rin'] } }),
    );
    expect(JSON.stringify(r.reply.mock.calls)).toContain('<#thread1>');
    expect(r.suggestion.delete).toHaveBeenCalled();
  });

  it('refuses other members but lets mods through', async () => {
    const w = world();
    const m = w.message(code(30));
    m.message.channel.messages.fetch.mockResolvedValue(m.message);
    const denied = await click(threadButton, ['msg1', 'rin'], {
      userId: 'budi',
      channel: m.message.channel,
    });
    expect(JSON.stringify(denied.reply.mock.calls)).toContain('penulis kodenya');
    expect(m.message.startThread).not.toHaveBeenCalled();

    await click(threadButton, ['msg1', 'rin'], {
      userId: 'dewi',
      access: 'mod',
      channel: m.message.channel,
    });
    expect(m.message.startThread).toHaveBeenCalled();
  });

  it('handles a deleted message and an existing thread', async () => {
    const w = world();
    const m = w.message(code(30));
    m.message.channel.messages.fetch.mockRejectedValueOnce(new Error('Unknown Message'));
    const gone = await click(threadButton, ['msg1', 'rin'], { channel: m.message.channel });
    expect(JSON.stringify(gone.reply.mock.calls)).toContain('sudah dihapus');
    expect(gone.suggestion.delete).toHaveBeenCalled();

    m.message.thread = { id: 'old' };
    m.message.channel.messages.fetch.mockResolvedValue(m.message);
    const existing = await click(threadButton, ['msg1', 'rin'], { channel: m.message.channel });
    expect(JSON.stringify(existing.reply.mock.calls)).toContain('<#old>');
    expect(m.message.startThread).not.toHaveBeenCalled();
  });
});

describe('dismiss button', () => {
  it('removes the suggestion for its author only', async () => {
    const denied = await click(dismissButton, ['rin'], { userId: 'budi' });
    expect(denied.suggestion.delete).not.toHaveBeenCalled();
    const done = await click(dismissButton, ['rin']);
    expect(done.deferUpdate).toHaveBeenCalled();
    expect(done.suggestion.delete).toHaveBeenCalled();
  });
});

describe('/codehelper', () => {
  const sub = (name: string): BotSubcommand =>
    codehelperCommand.subcommands.find((s) => s.name === name)!;
  const run = (w: ReturnType<typeof world>, name: string, options = {}) => {
    const ctx = createTestContext({
      module: w.ctx,
      options,
      overrides: { guild: w.guild as never },
    });
    return sub(name)
      .execute(ctx)
      .then(() => ctx);
  };
  const asChannel = (c: object) => c as GuildBasedChannel;

  it('is off by default and admin only', () => {
    expect(module.defaultEnabled).toBe(false);
    expect(codehelperCommand.access).toBe('admin');
  });

  it('sets the line count', async () => {
    const w = world();
    await run(w, 'baris', { jumlah: opt.integer(40) });
    expect(w.settings().minLines).toBe(40);
  });

  it('adds and removes watched channels, checking type and permissions', async () => {
    const w = world();
    const code = w.channel('code');
    const added = await run(w, 'channel', {
      channel: opt.channel(asChannel(code)),
      aktif: opt.boolean(true),
    });
    expect(w.settings().channelIds).toEqual(['code']);
    expect(replyText(added.replies[0])).toContain('<#code>');

    const forum = w.channel('forum', ChannelType.GuildForum);
    const bad = await run(w, 'channel', {
      channel: opt.channel(asChannel(forum)),
      aktif: opt.boolean(true),
    });
    expect(replyText(bad.replies[0])).toContain('text channel');

    const locked = w.channel('locked');
    locked.allowed.delete(PermissionFlagsBits.CreatePublicThreads);
    const missing = await run(w, 'channel', {
      channel: opt.channel(asChannel(locked)),
      aktif: opt.boolean(true),
    });
    expect(replyText(missing.replies[0])).toContain('Create Public Threads');

    const removed = await run(w, 'channel', {
      channel: opt.channel(asChannel(code)),
      aktif: opt.boolean(false),
    });
    expect(w.settings().channelIds).toEqual([]);
    expect(replyText(removed.replies[0])).toContain('semua text channel');
  });

  it('shows the settings', async () => {
    const w = world();
    w.base.saveSettings(G, { minLines: 30, channelIds: ['gone'] });
    const ctx = await run(w, 'lihat');
    const embed = (
      ctx.replies[0]!.payload as { embeds: { toJSON(): { fields: { value: string }[] } }[] }
    ).embeds[0]!.toJSON();
    expect(embed.fields[0]!.value).toBe('30');
    expect(embed.fields[1]!.value).toBe('_(channel dihapus)_');
  });
});
