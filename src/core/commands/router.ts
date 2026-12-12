import { randomUUID } from 'node:crypto';
import {
  MessageFlags,
  PermissionsBitField,
  type ChatInputCommandInteraction,
  type Guild,
  type GuildMember,
  type GuildTextBasedChannel,
  type Message,
  type MessageComponentInteraction,
} from 'discord.js';
import type { BotConfig } from '../config/bot-config.js';
import type { BaseEnv } from '../config/env.js';
import type { GuildConfig, GuildRepository } from '../database/guild-repository.js';
import type { EventBus } from '../module/event-bus.js';
import type { CommandEntry, ModuleRegistry } from '../module/registry.js';
import type { ModuleContext } from '../module/types.js';
import { errorEmbed } from '../ui/embeds.js';
import { Cooldowns } from '../utils/cooldown.js';
import type { Logger } from '../utils/logger.js';
import { ACCESS_LABEL, hasAccess, type AccessSubject } from './access.js';
import {
  createPrefixContext,
  createSlashContext,
  normalizePayload,
  resolvePrefixOptions,
  resolveSlashOptions,
} from './context.js';
import { moduleTitle } from '../module/define.js';
import { addressFor, mentionGreeting, stripBotMention } from '../persona/persona.js';
import {
  formatUsage,
  nextToken,
  parseArguments,
  parseCommandText,
  parseInvocation,
  type Invocation,
} from './prefix-parser.js';
import type { AccessLevel, BotSubcommand, CommandContext, CommandOption } from './types.js';

export interface RouterDeps {
  registry: ModuleRegistry;
  guilds: GuildRepository;
  botConfig: BotConfig;
  env: BaseEnv;
  logger: Logger;
  bus: EventBus;
  moduleContext(name: string): ModuleContext;
  isModuleEnabled(guildId: string, module: string): boolean;
  /** Called for unexpected errors (e.g. forward to the monitor channel). */
  onError?(error: unknown, info: { errorId: string; command: string; guildId: string }): void;
}

/** The runnable part of a command: the command itself or one subcommand. */
interface Target {
  access: AccessLevel;
  options: readonly CommandOption[];
  botPermissions: readonly bigint[];
  cooldownMs: number;
  execute(ctx: CommandContext): Promise<void>;
}

interface Prepared {
  entry: CommandEntry;
  target: Target;
  fullName: string;
  guild: Guild;
  member: GuildMember;
  channel: GuildTextBasedChannel | null;
  guildConfig: GuildConfig;
  deny(text: string): Promise<void>;
}

/** Repeated bare mentions from one user get one greeting per this window. */
const MENTION_GREETING_COOLDOWN_MS = 10_000;

function toTarget(entry: CommandEntry, sub?: BotSubcommand): Target | null {
  const command = entry.command;
  const runnable = sub ?? command;
  if (!runnable.execute) return null;
  return {
    access: sub?.access ?? command.access ?? 'everyone',
    options: runnable.options ?? [],
    botPermissions: runnable.botPermissions ?? [],
    cooldownMs: runnable.cooldownMs ?? 0,
    execute: runnable.execute.bind(runnable),
  };
}

export class CommandRouter {
  private readonly cooldowns = new Cooldowns();

  constructor(private readonly deps: RouterDeps) {}

  private guildConfig(guild: Guild): GuildConfig {
    return (
      this.deps.guilds.get(guild.id) ??
      this.deps.guilds.ensure(guild.id, guild.name, { prefix: this.deps.botConfig.prefix.default })
    );
  }

  private subject(member: GuildMember): AccessSubject {
    return {
      userId: member.id,
      roleIds: [...member.roles.cache.keys()],
      permissions: member.permissions,
    };
  }

  private title(moduleName: string): string {
    const module = this.deps.registry.get(moduleName);
    return module ? moduleTitle(module) : moduleName;
  }

  private caller(member: GuildMember): { isOwner: boolean; addressAs: string } {
    const owners = this.deps.env.OWNER_IDS;
    return {
      isOwner: owners.includes(member.id),
      addressAs: addressFor(
        { id: member.id, displayName: member.displayName },
        owners,
        this.deps.botConfig.persona,
      ),
    };
  }

  canUse(level: AccessLevel, member: GuildMember, guildConfig: GuildConfig): boolean {
    return hasAccess(level, this.subject(member), {
      ownerIds: this.deps.env.OWNER_IDS,
      guildConfig,
      botConfig: this.deps.botConfig,
    });
  }

  /** Module switch → access level → bot permissions → cooldown. Replies and returns false when blocked. */
  private async authorize(p: Prepared): Promise<boolean> {
    const { bus } = this.deps;
    const base = { guildId: p.guild.id, userId: p.member.id, command: p.fullName };

    if (!this.deps.isModuleEnabled(p.guild.id, p.entry.module)) {
      bus.emit('command.denied', { ...base, reason: 'module-disabled' });
      await p.deny(`Fitur **${this.title(p.entry.module)}** sedang nonaktif di server ini.`);
      return false;
    }
    if (!this.canUse(p.target.access, p.member, p.guildConfig)) {
      bus.emit('command.denied', { ...base, reason: 'access', detail: p.target.access });
      await p.deny(`Perintah ini khusus untuk **${ACCESS_LABEL[p.target.access]}**.`);
      return false;
    }
    const me = p.guild.members.me;
    if (p.target.botPermissions.length > 0 && me && p.channel) {
      const granted = p.channel.permissionsFor(me);
      const missing = p.target.botPermissions.filter((flag) => !granted?.has(flag));
      if (missing.length > 0) {
        const names = new PermissionsBitField(missing).toArray().join(', ');
        bus.emit('command.denied', { ...base, reason: 'bot-permissions', detail: names });
        await p.deny(`Bot belum punya izin: **${names}** di channel ini.`);
        return false;
      }
    }
    const remaining = this.cooldowns.hit(
      `${p.guild.id}:${p.member.id}:${p.fullName}`,
      p.target.cooldownMs,
    );
    if (remaining > 0) {
      await p.deny(
        `Tunggu ${Math.ceil(remaining / 1000)} detik lagi sebelum memakai perintah ini.`,
      );
      return false;
    }
    return true;
  }

  private async execute(p: Prepared, ctx: CommandContext): Promise<void> {
    try {
      await p.target.execute(ctx);
    } catch (error) {
      const errorId = randomUUID().slice(0, 8);
      ctx.logger.error({ err: error, errorId, command: p.fullName }, 'command failed');
      this.deps.bus.emit('command.failed', {
        guildId: p.guild.id,
        userId: p.member.id,
        command: p.fullName,
        errorId,
      });
      this.deps.onError?.(error, { errorId, command: p.fullName, guildId: p.guild.id });
      await ctx
        .reply(
          { embeds: [errorEmbed(`Terjadi kesalahan. Kode error: \`${errorId}\``)] },
          { ephemeral: true },
        )
        .catch(() => undefined);
    }
  }

  async handleChatInput(interaction: ChatInputCommandInteraction): Promise<void> {
    if (!interaction.inCachedGuild()) {
      await interaction.reply({
        content: 'Perintah ini hanya bisa dipakai di server.',
        flags: MessageFlags.Ephemeral,
      });
      return;
    }
    const entry = this.deps.registry.findCommand(interaction.commandName);
    if (!entry) return;
    const subName = entry.command.subcommands ? interaction.options.getSubcommand(false) : null;
    const sub = subName
      ? entry.command.subcommands?.find((candidate) => candidate.name === subName)
      : undefined;
    const target = toTarget(entry, sub);
    if (!target) return;

    const fullName = sub ? `${entry.command.name} ${sub.name}` : entry.command.name;
    const guildConfig = this.guildConfig(interaction.guild);
    const prepared: Prepared = {
      entry,
      target,
      fullName,
      guild: interaction.guild,
      member: interaction.member,
      channel: interaction.channel,
      guildConfig,
      deny: async (text) => {
        await interaction.reply({ embeds: [errorEmbed(text)], flags: MessageFlags.Ephemeral });
      },
    };
    if (!(await this.authorize(prepared))) return;

    const module = this.deps.moduleContext(entry.module);
    const ctx = createSlashContext(interaction, {
      guildConfig,
      botConfig: this.deps.botConfig,
      module,
      logger: module.logger.child({
        guildId: interaction.guildId,
        command: fullName,
        userId: interaction.user.id,
      }),
      options: resolveSlashOptions(interaction, target.options),
      commandName: fullName,
      ...this.caller(interaction.member),
      canUse: (level) => this.canUse(level, interaction.member, guildConfig),
    });
    await this.execute(prepared, ctx);
  }

  async handleMessage(message: Message): Promise<void> {
    if (!message.inGuild() || message.author.bot || message.webhookId) return;
    const guildConfig = this.guildConfig(message.guild);
    const { botConfig } = this.deps;
    const prefixOn = !botConfig.prefix.allowToggle || guildConfig.prefixEnabled;

    // "@Bot help" works like "!help" (even with prefix off); "@Bot" alone gets a greeting.
    const botId = message.client.user?.id;
    const afterMention =
      botConfig.persona.respondToMention && botId ? stripBotMention(message.content, botId) : null;
    let invocation: Invocation | null = null;
    if (afterMention !== null) invocation = parseCommandText(afterMention);
    else if (prefixOn) invocation = parseInvocation(message.content, guildConfig.prefix);
    const entry = invocation ? this.deps.registry.findCommand(invocation.name) : undefined;
    if (!invocation || !entry) {
      const repliedTo = botId ? await this.repliedToBot(message, botId) : null;
      const text = (afterMention ?? (repliedTo ? message.content : '')).trim();
      if ((afterMention !== null || repliedTo) && text.length > 0) {
        if (await this.converse(message, text, repliedTo, guildConfig)) return;
      }
      if (afterMention !== null) await this.greet(message, guildConfig, prefixOn);
      return;
    }

    const reply = async (text: string) => {
      const sent = await message.reply(normalizePayload({ embeds: [errorEmbed(text)] }));
      setTimeout(
        () => void sent.delete().catch(() => undefined),
        this.deps.botConfig.ephemeralPrefixReplyMs,
      ).unref();
    };
    const prefix = guildConfig.prefix;
    if (entry.command.slashOnly) {
      await reply(`Perintah ini hanya tersedia sebagai \`/${entry.command.name}\`.`);
      return;
    }

    let rest = invocation.rest;
    let sub: BotSubcommand | undefined;
    if (entry.command.subcommands) {
      const next = nextToken(rest);
      sub = entry.command.subcommands.find(
        (candidate) => candidate.name === next?.token.toLowerCase(),
      );
      if (!sub) {
        const list = entry.command.subcommands.map(
          (candidate) => `\`${prefix}${entry.command.name} ${candidate.name}\``,
        );
        await reply(`Pilih salah satu: ${list.join(', ')}`);
        return;
      }
      rest = next?.rest ?? '';
    }
    const target = toTarget(entry, sub);
    if (!target) return;

    const fullName = sub ? `${entry.command.name} ${sub.name}` : entry.command.name;
    const member = message.member ?? (await message.guild.members.fetch(message.author.id));
    const prepared: Prepared = {
      entry,
      target,
      fullName,
      guild: message.guild,
      member,
      channel: message.channel,
      guildConfig,
      deny: reply,
    };
    if (!(await this.authorize(prepared))) return;

    const parsed = parseArguments(rest, target.options);
    if (!parsed.ok) {
      await reply(
        `${parsed.error}.\nPenggunaan: \`${formatUsage(prefix, fullName, target.options)}\``,
      );
      return;
    }
    const options = await resolvePrefixOptions(message.guild, parsed.args);
    if (typeof options === 'string') {
      await reply(options);
      return;
    }
    const module = this.deps.moduleContext(entry.module);
    const ctx = createPrefixContext(message, member, {
      guildConfig,
      botConfig: this.deps.botConfig,
      module,
      logger: module.logger.child({
        guildId: message.guildId,
        command: fullName,
        userId: message.author.id,
      }),
      options,
      commandName: fullName,
      ...this.caller(member),
      canUse: (level) => this.canUse(level, member, guildConfig),
    });
    await this.execute(prepared, ctx);
  }

  /**
   * The bot's message this one replies to. Uses the cache first and fetches
   * only when the reply pings the bot, so ordinary replies cost no API call.
   */
  private async repliedToBot(message: Message<true>, botId: string): Promise<Message<true> | null> {
    const id = message.reference?.messageId;
    if (!id || message.reference?.channelId !== message.channelId) return null;
    const cached = message.channel.messages.cache.get(id);
    if (cached) return cached.author.id === botId ? cached : null;
    if (message.mentions.repliedUser?.id !== botId) return null;
    const fetched = await message.fetchReference().catch(() => null);
    return fetched?.author.id === botId && fetched.inGuild() ? fetched : null;
  }

  /** Offers the message to modules with a `conversation` handler, in module order. */
  private async converse(
    message: Message<true>,
    text: string,
    repliedTo: Message<true> | null,
    guildConfig: GuildConfig,
  ): Promise<boolean> {
    const handlers = this.deps.registry
      .available()
      .filter(
        (module) => module.conversation && this.deps.isModuleEnabled(message.guildId, module.name),
      );
    if (handlers.length === 0) return false;
    const member = message.member ?? (await message.guild.members.fetch(message.author.id));
    for (const module of handlers) {
      try {
        const handled = await module.conversation!(this.deps.moduleContext(module.name), {
          message,
          member,
          text,
          repliedTo,
          guildConfig,
          ...this.caller(member),
        });
        if (handled) return true;
      } catch (error) {
        this.deps.logger.error({ err: error, module: module.name }, 'conversation handler failed');
        return true;
      }
    }
    return false;
  }

  private async greet(
    message: Message<true>,
    guildConfig: GuildConfig,
    prefixOn: boolean,
  ): Promise<void> {
    const key = `${message.guildId}:${message.author.id}:@mention`;
    if (this.cooldowns.hit(key, MENTION_GREETING_COOLDOWN_MS) > 0) return;
    const member = message.member ?? (await message.guild.members.fetch(message.author.id));
    const text = mentionGreeting({
      addressAs: this.caller(member).addressAs,
      self: this.deps.botConfig.persona.selfReference,
      botName: this.deps.botConfig.displayName,
      prefixHelp: prefixOn ? `${guildConfig.prefix}help` : null,
      now: new Date(),
      timeZone: this.deps.botConfig.persona.timeZone,
    });
    await message.reply(normalizePayload(text));
  }

  /** Routes `<module>:<id>[:data]` buttons and select menus to the owning module. */
  async handleComponent(interaction: MessageComponentInteraction): Promise<void> {
    if (!interaction.inCachedGuild()) return;
    const [moduleName = '', id = '', ...data] = interaction.customId.split(':');
    const handler = this.deps.registry
      .get(moduleName)
      ?.components?.find((candidate) => candidate.id === id);
    if (!handler) return;

    const deny = (text: string) =>
      interaction
        .reply({ embeds: [errorEmbed(text)], flags: MessageFlags.Ephemeral })
        .then(() => undefined);
    if (!this.deps.isModuleEnabled(interaction.guildId, moduleName)) {
      await deny(`Fitur **${this.title(moduleName)}** sedang nonaktif di server ini.`);
      return;
    }
    const guildConfig = this.guildConfig(interaction.guild);
    const access = handler.access ?? 'everyone';
    if (!this.canUse(access, interaction.member, guildConfig)) {
      await deny(`Tombol ini khusus untuk **${ACCESS_LABEL[access]}**.`);
      return;
    }
    const module = this.deps.moduleContext(moduleName);
    try {
      await handler.handle({
        interaction,
        module,
        guildConfig,
        data,
        canUse: (level) => this.canUse(level, interaction.member, guildConfig),
      });
    } catch (error) {
      const errorId = randomUUID().slice(0, 8);
      module.logger.error(
        { err: error, errorId, component: interaction.customId },
        'component failed',
      );
      this.deps.onError?.(error, {
        errorId,
        command: interaction.customId,
        guildId: interaction.guildId,
      });
      const payload = {
        embeds: [errorEmbed(`Terjadi kesalahan. Kode error: \`${errorId}\``)],
        flags: MessageFlags.Ephemeral,
      } as const;
      await (
        interaction.replied || interaction.deferred
          ? interaction.followUp(payload)
          : interaction.reply(payload)
      ).catch(() => undefined);
    }
  }
}
