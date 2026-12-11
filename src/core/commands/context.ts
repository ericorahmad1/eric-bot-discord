import {
  MessageFlags,
  type BaseMessageOptions,
  type ChatInputCommandInteraction,
  type Guild,
  type GuildBasedChannel,
  type GuildMember,
  type Message,
  type MessageMentionOptions,
  type Role,
  type User,
} from 'discord.js';
import type { BotConfig } from '../config/bot-config.js';
import type { GuildConfig } from '../database/guild-repository.js';
import type { ModuleContext } from '../module/types.js';
import type { Logger } from '../utils/logger.js';
import type { RawArgument } from './prefix-parser.js';
import type {
  AccessLevel,
  CommandContext,
  CommandOption,
  CommandOptions,
  ReplyOptions,
  ReplyPayload,
} from './types.js';

export type ResolvedOption =
  | { type: 'string'; value: string }
  | { type: 'integer'; value: number }
  | { type: 'number'; value: number }
  | { type: 'boolean'; value: boolean }
  | { type: 'user'; user: User; member: GuildMember | null }
  | { type: 'role'; role: Role }
  | { type: 'channel'; channel: GuildBasedChannel };

export const SAFE_MENTIONS: MessageMentionOptions = { parse: [], repliedUser: false };

/** Mentions are off unless the payload explicitly opts in (SPEC rule: no accidental pings). */
export function normalizePayload(payload: ReplyPayload): BaseMessageOptions {
  if (typeof payload === 'string') return { content: payload, allowedMentions: SAFE_MENTIONS };
  return { ...payload, allowedMentions: payload.allowedMentions ?? SAFE_MENTIONS };
}

export class ResolvedOptions implements CommandOptions {
  constructor(private readonly values: ReadonlyMap<string, ResolvedOption>) {}

  private pick<T extends ResolvedOption['type']>(
    name: string,
    types: readonly T[],
    required: boolean | undefined,
  ): Extract<ResolvedOption, { type: T }> | null {
    const value = this.values.get(name);
    if (value && (types as readonly string[]).includes(value.type)) {
      return value as Extract<ResolvedOption, { type: T }>;
    }
    if (required) throw new Error(`Required option "${name}" is missing`);
    return null;
  }

  getString(name: string, required: true): string;
  getString(name: string, required?: boolean): string | null;
  getString(name: string, required?: boolean): string | null {
    return this.pick(name, ['string'], required)?.value ?? null;
  }

  getInteger(name: string, required: true): number;
  getInteger(name: string, required?: boolean): number | null;
  getInteger(name: string, required?: boolean): number | null {
    return this.pick(name, ['integer'], required)?.value ?? null;
  }

  getNumber(name: string, required: true): number;
  getNumber(name: string, required?: boolean): number | null;
  getNumber(name: string, required?: boolean): number | null {
    return this.pick(name, ['number', 'integer'], required)?.value ?? null;
  }

  getBoolean(name: string, required: true): boolean;
  getBoolean(name: string, required?: boolean): boolean | null;
  getBoolean(name: string, required?: boolean): boolean | null {
    return this.pick(name, ['boolean'], required)?.value ?? null;
  }

  getUser(name: string, required: true): User;
  getUser(name: string, required?: boolean): User | null;
  getUser(name: string, required?: boolean): User | null {
    return this.pick(name, ['user'], required)?.user ?? null;
  }

  getMember(name: string): GuildMember | null {
    return this.pick(name, ['user'], false)?.member ?? null;
  }

  getRole(name: string, required: true): Role;
  getRole(name: string, required?: boolean): Role | null;
  getRole(name: string, required?: boolean): Role | null {
    return this.pick(name, ['role'], required)?.role ?? null;
  }

  getChannel(name: string, required: true): GuildBasedChannel;
  getChannel(name: string, required?: boolean): GuildBasedChannel | null;
  getChannel(name: string, required?: boolean): GuildBasedChannel | null {
    return this.pick(name, ['channel'], required)?.channel ?? null;
  }
}

/** Reads slash options into the shared representation. */
export function resolveSlashOptions(
  interaction: ChatInputCommandInteraction<'cached'>,
  definitions: readonly CommandOption[],
): ResolvedOptions {
  const values = new Map<string, ResolvedOption>();
  const data = interaction.options;
  for (const option of definitions) {
    switch (option.type) {
      case 'string': {
        const value = data.getString(option.name);
        if (value !== null) values.set(option.name, { type: 'string', value });
        break;
      }
      case 'integer':
      case 'number': {
        const value =
          option.type === 'integer' ? data.getInteger(option.name) : data.getNumber(option.name);
        if (value !== null) values.set(option.name, { type: option.type, value });
        break;
      }
      case 'boolean': {
        const value = data.getBoolean(option.name);
        if (value !== null) values.set(option.name, { type: 'boolean', value });
        break;
      }
      case 'user': {
        const user = data.getUser(option.name);
        if (user)
          values.set(option.name, { type: 'user', user, member: data.getMember(option.name) });
        break;
      }
      case 'role': {
        const role = data.getRole(option.name);
        if (role) values.set(option.name, { type: 'role', role });
        break;
      }
      case 'channel': {
        const channel = data.getChannel(option.name);
        if (channel) values.set(option.name, { type: 'channel', channel });
        break;
      }
    }
  }
  return new ResolvedOptions(values);
}

/** Resolves prefix IDs to Discord objects. Returns an error message for unknown IDs. */
export async function resolvePrefixOptions(
  guild: Guild,
  args: ReadonlyMap<string, RawArgument>,
): Promise<ResolvedOptions | string> {
  const values = new Map<string, ResolvedOption>();
  for (const [name, arg] of args) {
    switch (arg.type) {
      case 'string':
        values.set(name, { type: 'string', value: arg.value });
        break;
      case 'integer':
      case 'number':
        values.set(name, { type: arg.type, value: arg.value });
        break;
      case 'boolean':
        values.set(name, { type: 'boolean', value: arg.value });
        break;
      case 'user': {
        const user = await guild.client.users.fetch(arg.id).catch(() => null);
        if (!user) return `user \`${arg.id}\` tidak ditemukan`;
        const member = await guild.members.fetch(arg.id).catch(() => null);
        values.set(name, { type: 'user', user, member });
        break;
      }
      case 'role': {
        const role = await guild.roles.fetch(arg.id).catch(() => null);
        if (!role) return `role \`${arg.id}\` tidak ditemukan`;
        values.set(name, { type: 'role', role });
        break;
      }
      case 'channel': {
        const channel = await guild.channels.fetch(arg.id).catch(() => null);
        if (!channel) return `channel \`${arg.id}\` tidak ditemukan`;
        values.set(name, { type: 'channel', channel });
        break;
      }
    }
  }
  return new ResolvedOptions(values);
}

interface ContextBase {
  guildConfig: GuildConfig;
  botConfig: BotConfig;
  module: ModuleContext;
  logger: Logger;
  options: CommandOptions;
  commandName: string;
  isOwner: boolean;
  addressAs: string;
  canUse(level: AccessLevel): boolean;
}

export function createSlashContext(
  interaction: ChatInputCommandInteraction<'cached'>,
  base: ContextBase,
): CommandContext {
  let answered = false;
  return {
    ...base,
    source: 'slash',
    message: null,
    client: interaction.client,
    guild: interaction.guild,
    member: interaction.member,
    user: interaction.user,
    channel: interaction.channel,
    async defer(options?: ReplyOptions) {
      if (interaction.deferred || interaction.replied) return;
      await interaction.deferReply(options?.ephemeral ? { flags: MessageFlags.Ephemeral } : {});
    },
    async reply(payload: ReplyPayload, options?: ReplyOptions) {
      const message = normalizePayload(payload);
      const flags = options?.ephemeral ? MessageFlags.Ephemeral : undefined;
      if (interaction.deferred && !answered) {
        await interaction.editReply(message);
      } else if (interaction.replied || interaction.deferred) {
        await interaction.followUp({ ...message, ...(flags ? { flags } : {}) });
      } else {
        await interaction.reply({ ...message, ...(flags ? { flags } : {}) });
      }
      answered = true;
    },
  };
}

export function createPrefixContext(
  message: Message<true>,
  member: GuildMember,
  base: ContextBase,
): CommandContext {
  return {
    ...base,
    source: 'prefix',
    message,
    client: message.client,
    guild: message.guild,
    member,
    user: message.author,
    channel: message.channel,
    async defer() {
      if (message.channel.isSendable()) await message.channel.sendTyping().catch(() => undefined);
    },
    async reply(payload: ReplyPayload, options?: ReplyOptions) {
      const sent = await message.reply(normalizePayload(payload));
      if (options?.ephemeral) {
        setTimeout(
          () => void sent.delete().catch(() => undefined),
          base.botConfig.ephemeralPrefixReplyMs,
        ).unref();
      }
    },
  };
}
