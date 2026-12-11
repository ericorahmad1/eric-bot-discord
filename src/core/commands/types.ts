import type {
  BaseMessageOptions,
  Client,
  Guild,
  GuildBasedChannel,
  GuildMember,
  GuildTextBasedChannel,
  Message,
  MessageMentionOptions,
  Role,
  User,
} from 'discord.js';
import type { BotConfig } from '../config/bot-config.js';
import type { GuildConfig } from '../database/guild-repository.js';
import type { ModuleContext } from '../module/types.js';
import type { Logger } from '../utils/logger.js';

/** Who may run a command (SPEC §8.2). */
export type AccessLevel = 'everyone' | 'mod' | 'admin' | 'owner';

export type OptionType = 'string' | 'integer' | 'number' | 'boolean' | 'user' | 'role' | 'channel';

/**
 * One option definition feeds both the slash command builder and the prefix
 * parser, so `/cmd` and `!cmd` always accept the same arguments.
 */
export interface CommandOption {
  name: string;
  description: string;
  type: OptionType;
  required?: boolean;
  choices?: readonly { name: string; value: string | number }[];
  minValue?: number;
  maxValue?: number;
  maxLength?: number;
  /**
   * Slash only: the prefix form skips it. Lets a free-text option come first,
   * e.g. `!play sc song title` while `/play` also offers a `sumber` menu.
   */
  slashOnly?: boolean;
}

interface CommandBase {
  name: string;
  description: string;
  options?: readonly CommandOption[];
  /** Defaults to `everyone`. On a subcommand it overrides the parent's level. */
  access?: AccessLevel;
  /** Permissions the bot itself needs in the channel, e.g. `PermissionFlagsBits.ManageMessages`. */
  botPermissions?: readonly bigint[];
  cooldownMs?: number;
}

export interface BotSubcommand extends CommandBase {
  execute(ctx: CommandContext): Promise<void>;
}

export type BotCommand = CommandBase & {
  /** Only available as a slash command (needs modals, menus or rich pickers). */
  slashOnly?: boolean;
  /** Extra names for the prefix form, e.g. `!p` for `!play`. */
  aliases?: readonly string[];
} & (
    | { execute(ctx: CommandContext): Promise<void>; subcommands?: undefined }
    | { subcommands: readonly BotSubcommand[]; execute?: undefined }
  );

export type ReplyPayload =
  | string
  | (Omit<BaseMessageOptions, 'allowedMentions'> & { allowedMentions?: MessageMentionOptions });

export interface ReplyOptions {
  /** Slash: only the caller sees it. Prefix: the reply deletes itself after a while. */
  ephemeral?: boolean;
}

export interface CommandOptions {
  getString(name: string, required: true): string;
  getString(name: string, required?: boolean): string | null;
  getInteger(name: string, required: true): number;
  getInteger(name: string, required?: boolean): number | null;
  getNumber(name: string, required: true): number;
  getNumber(name: string, required?: boolean): number | null;
  getBoolean(name: string, required: true): boolean;
  getBoolean(name: string, required?: boolean): boolean | null;
  getUser(name: string, required: true): User;
  getUser(name: string, required?: boolean): User | null;
  getMember(name: string): GuildMember | null;
  getRole(name: string, required: true): Role;
  getRole(name: string, required?: boolean): Role | null;
  getChannel(name: string, required: true): GuildBasedChannel;
  getChannel(name: string, required?: boolean): GuildBasedChannel | null;
}

/** The same surface for slash and prefix invocations (SPEC §8.1). */
export interface CommandContext {
  readonly source: 'slash' | 'prefix';
  readonly client: Client<true>;
  readonly guild: Guild;
  readonly member: GuildMember;
  readonly user: User;
  readonly channel: GuildTextBasedChannel | null;
  readonly guildConfig: GuildConfig;
  readonly botConfig: BotConfig;
  readonly module: ModuleContext;
  readonly logger: Logger;
  readonly options: CommandOptions;
  /** Full invoked name, e.g. `setup module`. */
  readonly commandName: string;
  /** The message that invoked a prefix command; null for slash commands. */
  readonly message: Message<true> | null;
  /** Whether the caller is in OWNER_IDS. */
  readonly isOwner: boolean;
  /** How to address the caller in replies: `persona.ownerTitle` for owners, else their display name. */
  readonly addressAs: string;
  /** Whether the caller has at least this access level (for rules that depend on `BotConfig`). */
  canUse(level: AccessLevel): boolean;
  /** Slash: deferReply. Prefix: typing indicator. Call it first when work may take over ~2 seconds. */
  defer(options?: ReplyOptions): Promise<void>;
  reply(payload: ReplyPayload, options?: ReplyOptions): Promise<void>;
}
