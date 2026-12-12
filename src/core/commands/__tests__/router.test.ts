import {
  PermissionsBitField,
  type ChatInputCommandInteraction,
  type Message,
  type MessageComponentInteraction,
} from 'discord.js';
import { describe, expect, it, vi } from 'vitest';
import { defineBotConfig, type BotConfig } from '../../config/bot-config.js';
import { GuildRepository } from '../../database/guild-repository.js';
import { EventBus, type BusEvents } from '../../module/event-bus.js';
import { defineModule } from '../../module/define.js';
import { ModuleRegistry } from '../../module/registry.js';
import type { ModuleContext } from '../../module/types.js';
import {
  createTestDb,
  createTestEnv,
  createTestModuleContext,
  TEST_GUILD_ID,
  TEST_OWNER_ID,
} from '../../testing/index.js';
import { createSilentLogger } from '../../utils/logger.js';
import { CommandRouter } from '../router.js';
import type { CommandContext } from '../types.js';

const USER_ID = '500000000000000001';
const BOT_ID = '500000000000000009';

interface Setup {
  router: CommandRouter;
  calls: { name: string; ctx: CommandContext }[];
  clicks: { data: readonly string[]; isMod: boolean }[];
  events: { name: keyof BusEvents; payload: unknown }[];
  guilds: GuildRepository;
  enabled: Map<string, boolean>;
}

function setup(botConfig: BotConfig = defineBotConfig({ id: 't', displayName: 'T' })): Setup {
  const calls: Setup['calls'] = [];
  const clicks: Setup['clicks'] = [];
  const mod = defineModule({
    name: 'tools',
    description: 'Tools',
    components: [
      {
        id: 'peek',
        handle: ({ data, canUse }) => {
          clicks.push({ data, isMod: canUse('mod') });
          return Promise.resolve();
        },
      },
    ],
    commands: [
      {
        name: 'echo',
        description: 'Echo',
        options: [{ name: 'text', description: 't', type: 'string', required: true }],
        cooldownMs: 10_000,
        async execute(ctx) {
          calls.push({ name: 'echo', ctx });
          await ctx.reply(ctx.options.getString('text', true));
        },
      },
      {
        name: 'cfg',
        description: 'Config',
        access: 'admin',
        subcommands: [
          {
            name: 'show',
            description: 'Show',
            access: 'everyone',
            execute: (ctx) => {
              calls.push({ name: 'cfg show', ctx });
              return Promise.resolve();
            },
          },
          {
            name: 'set',
            description: 'Set',
            execute: (ctx) => {
              calls.push({ name: 'cfg set', ctx });
              return Promise.resolve();
            },
          },
        ],
      },
      {
        name: 'boom',
        description: 'Fails',
        execute: () => Promise.reject(new Error('kaboom')),
      },
    ],
  });
  const db = createTestDb();
  const guilds = new GuildRepository(db);
  const bus = new EventBus(createSilentLogger());
  const events: Setup['events'] = [];
  for (const name of ['command.denied', 'command.failed'] as const) {
    bus.on(name, (payload) => {
      events.push({ name, payload });
    });
  }
  const enabled = new Map<string, boolean>();
  const ctx: ModuleContext = { ...createTestModuleContext(mod, { db }), bus };
  const router = new CommandRouter({
    registry: new ModuleRegistry([mod], {}),
    guilds,
    botConfig,
    env: createTestEnv(),
    logger: createSilentLogger(),
    bus,
    moduleContext: () => ctx,
    isModuleEnabled: (_guildId, name) => enabled.get(name) ?? true,
  });
  return { router, calls, clicks, events, guilds, enabled };
}

function fakeGuild() {
  return { id: TEST_GUILD_ID, name: 'Test', members: { me: null, fetch: vi.fn() }, client: {} };
}

function fakeMember(id = USER_ID, roleIds: string[] = []) {
  return {
    id,
    displayName: id === TEST_OWNER_ID ? 'Owner' : 'Member',
    roles: { cache: new Map(roleIds.map((role) => [role, {}])) },
    permissions: new PermissionsBitField(),
  };
}

function slash(
  name: string,
  opts: { sub?: string; text?: string; userId?: string; roles?: string[] } = {},
) {
  const reply = vi.fn(() => Promise.resolve());
  const interaction = {
    commandName: name,
    guildId: TEST_GUILD_ID,
    guild: fakeGuild(),
    member: fakeMember(opts.userId, opts.roles),
    user: { id: opts.userId ?? USER_ID },
    channel: null,
    client: {},
    deferred: false,
    replied: false,
    inCachedGuild: () => true,
    reply,
    options: {
      getSubcommand: () => opts.sub ?? null,
      getString: (option: string) => (option === 'text' ? (opts.text ?? null) : null),
    },
  };
  return { interaction: interaction as unknown as ChatInputCommandInteraction, reply };
}

function prefix(content: string, userId = USER_ID) {
  const sent = { delete: vi.fn(() => Promise.resolve()) };
  const reply = vi.fn(() => Promise.resolve(sent));
  const message = {
    content,
    author: { id: userId, bot: false },
    webhookId: null,
    guildId: TEST_GUILD_ID,
    guild: fakeGuild(),
    member: fakeMember(userId),
    channel: { isSendable: () => true, sendTyping: vi.fn() },
    client: { user: { id: BOT_ID } },
    inGuild: () => true,
    reply,
  };
  return { message: message as unknown as Message, reply };
}

const textOf = (mock: ReturnType<typeof vi.fn>) => JSON.stringify(mock.mock.calls);

describe('CommandRouter: slash', () => {
  it('runs the command with resolved options and safe mentions', async () => {
    const s = setup();
    const { interaction, reply } = slash('echo', { text: 'hi @everyone' });
    await s.router.handleChatInput(interaction);
    expect(s.calls.map((c) => c.name)).toEqual(['echo']);
    expect(reply).toHaveBeenCalledWith({
      content: 'hi @everyone',
      allowedMentions: { parse: [], repliedUser: false },
    });
  });

  it('denies when the module is switched off and emits an event', async () => {
    const s = setup();
    s.enabled.set('tools', false);
    const { interaction, reply } = slash('echo', { text: 'x' });
    await s.router.handleChatInput(interaction);
    expect(s.calls).toHaveLength(0);
    expect(textOf(reply)).toContain('nonaktif');
    expect(s.events[0]).toMatchObject({
      name: 'command.denied',
      payload: { reason: 'module-disabled' },
    });
  });

  it('applies subcommand access overrides', async () => {
    const s = setup();
    await s.router.handleChatInput(slash('cfg', { sub: 'show' }).interaction);
    const denied = slash('cfg', { sub: 'set' });
    await s.router.handleChatInput(denied.interaction);
    expect(s.calls.map((c) => c.name)).toEqual(['cfg show']);
    expect(textOf(denied.reply)).toContain('admin');
    expect(s.events).toContainEqual({
      name: 'command.denied',
      payload: expect.objectContaining({ reason: 'access', command: 'cfg set' }) as unknown,
    });
  });

  it('lets owners and the admin role through', async () => {
    const s = setup();
    await s.router.handleChatInput(slash('cfg', { sub: 'set', userId: TEST_OWNER_ID }).interaction);
    s.guilds.update(TEST_GUILD_ID, { adminRoleId: '600000000000000001' });
    await s.router.handleChatInput(
      slash('cfg', { sub: 'set', roles: ['600000000000000001'] }).interaction,
    );
    expect(s.calls.map((c) => c.name)).toEqual(['cfg set', 'cfg set']);
  });

  it('enforces cooldowns per user and command', async () => {
    const s = setup();
    await s.router.handleChatInput(slash('echo', { text: 'a' }).interaction);
    const second = slash('echo', { text: 'b' });
    await s.router.handleChatInput(second.interaction);
    expect(s.calls).toHaveLength(1);
    expect(textOf(second.reply)).toContain('Tunggu');
  });

  it('turns exceptions into an error reply with a code', async () => {
    const s = setup();
    const { interaction, reply } = slash('boom');
    await s.router.handleChatInput(interaction);
    expect(textOf(reply)).toContain('Kode error');
    expect(s.events[0]?.name).toBe('command.failed');
  });

  it('ignores unknown commands', async () => {
    const s = setup();
    const { interaction, reply } = slash('nope');
    await s.router.handleChatInput(interaction);
    expect(reply).not.toHaveBeenCalled();
  });
});

describe('CommandRouter: prefix', () => {
  it('runs the same command as the slash form', async () => {
    const s = setup();
    const { message, reply } = prefix('!echo hello world');
    await s.router.handleMessage(message);
    expect(s.calls[0]?.ctx.source).toBe('prefix');
    expect(reply).toHaveBeenCalledWith({
      content: 'hello world',
      allowedMentions: { parse: [], repliedUser: false },
    });
  });

  it('routes subcommands', async () => {
    const s = setup();
    await s.router.handleMessage(prefix('!cfg show').message);
    expect(s.calls.map((c) => c.name)).toEqual(['cfg show']);
  });

  it('explains usage when arguments are missing', async () => {
    const s = setup();
    const { message, reply } = prefix('!echo');
    await s.router.handleMessage(message);
    expect(s.calls).toHaveLength(0);
    expect(textOf(reply)).toContain('!echo <text>');
  });

  it('ignores bots, other prefixes and switched-off prefix', async () => {
    const s = setup(defineBotConfig({ id: 't', displayName: 'T', prefix: { allowToggle: true } }));
    const bot = prefix('!echo hi');
    (bot.message.author as { bot: boolean }).bot = true;
    await s.router.handleMessage(bot.message);
    await s.router.handleMessage(prefix('?echo hi').message);
    s.guilds.update(TEST_GUILD_ID, { prefixEnabled: false });
    await s.router.handleMessage(prefix('!echo hi').message);
    expect(s.calls).toHaveLength(0);
  });

  it('keeps prefix on when the bot does not allow toggling it', async () => {
    const s = setup(defineBotConfig({ id: 't', displayName: 'T', prefix: { allowToggle: false } }));
    s.guilds.ensure(TEST_GUILD_ID, 'Test', { prefix: '!' });
    s.guilds.update(TEST_GUILD_ID, { prefixEnabled: false });
    await s.router.handleMessage(prefix('!echo hi').message);
    expect(s.calls).toHaveLength(1);
  });
});

describe('CommandRouter: persona and mentions', () => {
  const eric = () =>
    defineBotConfig({ id: 't', displayName: 'T', persona: { ownerTitle: 'Tuan' } });

  it('tells commands how to address the caller', async () => {
    const s = setup(eric());
    await s.router.handleMessage(prefix('!echo hi', TEST_OWNER_ID).message);
    await s.router.handleMessage(prefix('!echo hi').message);
    expect(s.calls.map((c) => [c.ctx.isOwner, c.ctx.addressAs])).toEqual([
      [true, 'Tuan'],
      [false, 'Member'],
    ]);
  });

  it('runs commands after a bot mention, even with prefix off', async () => {
    const s = setup(defineBotConfig({ id: 't', displayName: 'T', prefix: { allowToggle: true } }));
    s.guilds.ensure(TEST_GUILD_ID, 'Test', { prefix: '!' });
    s.guilds.update(TEST_GUILD_ID, { prefixEnabled: false });
    await s.router.handleMessage(prefix(`<@${BOT_ID}> echo hi`).message);
    expect(s.calls.map((c) => c.name)).toEqual(['echo']);
  });

  it('greets a bare mention (once per cooldown) and addresses the owner by title', async () => {
    const s = setup(eric());
    const first = prefix(`<@${BOT_ID}>`, TEST_OWNER_ID);
    await s.router.handleMessage(first.message);
    expect(textOf(first.reply)).toMatch(/Tuan/);
    expect(textOf(first.reply)).toContain('"parse":[]');

    const again = prefix(`<@${BOT_ID}> apa kabar`, TEST_OWNER_ID);
    await s.router.handleMessage(again.message);
    expect(again.reply).not.toHaveBeenCalled();
    expect(s.calls).toHaveLength(0);
  });

  it('stays quiet on mentions when respondToMention is off', async () => {
    const s = setup(
      defineBotConfig({ id: 't', displayName: 'T', persona: { respondToMention: false } }),
    );
    const m = prefix(`<@${BOT_ID}>`);
    await s.router.handleMessage(m.message);
    expect(m.reply).not.toHaveBeenCalled();
  });
});

describe('CommandRouter: conversations', () => {
  function chatSetup(answer: boolean | Error = true) {
    const inputs: { text: string; repliedTo: unknown; addressAs: string }[] = [];
    const chat = defineModule({
      name: 'chat',
      description: 'Chat',
      commands: [
        {
          name: 'echo',
          description: 'Echo',
          execute: (ctx) => ctx.reply('echo'),
        },
      ],
      conversation(_ctx, input) {
        inputs.push({ text: input.text, repliedTo: input.repliedTo, addressAs: input.addressAs });
        return answer instanceof Error ? Promise.reject(answer) : Promise.resolve(answer);
      },
    });
    const db = createTestDb();
    const enabled = new Map<string, boolean>();
    const router = new CommandRouter({
      registry: new ModuleRegistry([chat], {}),
      guilds: new GuildRepository(db),
      botConfig: defineBotConfig({ id: 't', displayName: 'T', persona: { ownerTitle: 'Tuan' } }),
      env: createTestEnv(),
      logger: createSilentLogger(),
      bus: new EventBus(createSilentLogger()),
      moduleContext: () => createTestModuleContext(chat, { db }),
      isModuleEnabled: (_guildId, name) => enabled.get(name) ?? true,
    });
    return { router, inputs, enabled };
  }

  /** A message replying to `target` (found in the channel cache). */
  function replyTo(content: string, target: { id: string; authorId: string }) {
    const m = prefix(content);
    const cached = { id: target.id, author: { id: target.authorId }, inGuild: () => true };
    Object.assign(m.message, {
      channelId: 'c1',
      reference: { messageId: target.id, channelId: 'c1' },
      mentions: { repliedUser: null },
      channel: { messages: { cache: new Map([[target.id, cached]]) } },
    });
    return m;
  }

  it('hands "@Bot <question>" to the module instead of greeting', async () => {
    const s = chatSetup();
    const m = prefix(`<@${BOT_ID}> siapa kamu?`, TEST_OWNER_ID);
    await s.router.handleMessage(m.message);
    expect(s.inputs).toEqual([{ text: 'siapa kamu?', repliedTo: null, addressAs: 'Tuan' }]);
    expect(m.reply).not.toHaveBeenCalled();
  });

  it('still runs commands and greets bare mentions', async () => {
    const s = chatSetup();
    const command = prefix(`<@${BOT_ID}> echo`);
    await s.router.handleMessage(command.message);
    expect(textOf(command.reply)).toContain('echo');
    const bare = prefix(`<@${BOT_ID}>`);
    await s.router.handleMessage(bare.message);
    expect(s.inputs).toHaveLength(0);
    expect(bare.reply).toHaveBeenCalledOnce();
  });

  it('greets when the module declines or is switched off', async () => {
    const declined = chatSetup(false);
    const m = prefix(`<@${BOT_ID}> halo`);
    await declined.router.handleMessage(m.message);
    expect(declined.inputs).toHaveLength(1);
    expect(m.reply).toHaveBeenCalledOnce();

    const off = chatSetup();
    off.enabled.set('chat', false);
    await off.router.handleMessage(prefix(`<@${BOT_ID}> halo`).message);
    expect(off.inputs).toHaveLength(0);
  });

  it('treats a reply to the bot as a conversation, and ignores replies to others', async () => {
    const s = chatSetup();
    await s.router.handleMessage(replyTo('terus gimana?', { id: 'm1', authorId: BOT_ID }).message);
    expect(s.inputs).toHaveLength(1);
    expect(s.inputs[0]?.text).toBe('terus gimana?');
    expect(s.inputs[0]?.repliedTo).toMatchObject({ id: 'm1' });

    await s.router.handleMessage(replyTo('setuju', { id: 'm2', authorId: USER_ID }).message);
    expect(s.inputs).toHaveLength(1);
  });

  it('swallows a failing handler without greeting', async () => {
    const s = chatSetup(new Error('boom'));
    const m = prefix(`<@${BOT_ID}> halo`);
    await s.router.handleMessage(m.message);
    expect(m.reply).not.toHaveBeenCalled();
  });
});

function click(customId: string, roleIds: string[] = []) {
  const reply = vi.fn(() => Promise.resolve());
  const interaction = {
    customId,
    guildId: TEST_GUILD_ID,
    guild: fakeGuild(),
    member: fakeMember(USER_ID, roleIds),
    inCachedGuild: () => true,
    reply,
  };
  return { interaction: interaction as unknown as MessageComponentInteraction, reply };
}

describe('CommandRouter: components', () => {
  it("routes to the module's handler with the data and the clicker's access", async () => {
    const s = setup();
    s.guilds.ensure(TEST_GUILD_ID, 'Test', { prefix: '!' });
    s.guilds.update(TEST_GUILD_ID, { modRoleId: 'mods' });
    await s.router.handleComponent(click('tools:peek:a:b').interaction);
    await s.router.handleComponent(click('tools:peek', ['mods']).interaction);
    await s.router.handleComponent(click('tools:unknown').interaction);
    expect(s.clicks).toEqual([
      { data: ['a', 'b'], isMod: false },
      { data: [], isMod: true },
    ]);
  });

  it('denies while the module is switched off', async () => {
    const s = setup();
    s.enabled.set('tools', false);
    const { interaction, reply } = click('tools:peek');
    await s.router.handleComponent(interaction);
    expect(s.clicks).toHaveLength(0);
    expect(textOf(reply)).toContain('nonaktif');
  });
});
