import type {
  Client,
  ClientEvents,
  GatewayIntentBits,
  GuildMember,
  Message,
  MessageComponentInteraction,
  Partials,
} from 'discord.js';
import type { z } from 'zod';
import type { AccessLevel, BotCommand } from '../commands/types.js';
import type { BotConfig } from '../config/bot-config.js';
import type { BaseEnv } from '../config/env.js';
import type { Db } from '../database/connection.js';
import type { GuildConfig, GuildRepository } from '../database/guild-repository.js';
import type { Migration } from '../database/migrator.js';
import type { Logger } from '../utils/logger.js';
import type { EventBus } from './event-bus.js';

/** What a module receives at runtime. One instance per module. */
export interface ModuleContext {
  readonly name: string;
  readonly client: Client;
  readonly db: Db;
  readonly logger: Logger;
  readonly bus: EventBus;
  readonly botConfig: BotConfig;
  readonly env: BaseEnv;
  /** This module's own env, parsed with its `env` schema (empty object when it has none). */
  readonly moduleEnv: Readonly<Record<string, unknown>>;
  readonly guilds: GuildRepository;
  /** Whether the module is switched on for a guild. */
  isEnabled(guildId: string): boolean;
  /** Whether this process serves the guild (dev/prod split, SPEC §3). Jobs must check it. */
  handlesGuild(guildId: string): boolean;
  /** Guild settings parsed with the module's `settings` schema (defaults applied). */
  settings<T>(guildId: string): T;
  saveSettings(guildId: string, settings: unknown): void;
}

export interface EventHandler<K extends keyof ClientEvents = keyof ClientEvents> {
  event: K;
  handle(ctx: ModuleContext, ...args: ClientEvents[K]): void | Promise<void>;
}

export type AnyEventHandler = { [K in keyof ClientEvents]: EventHandler<K> }[keyof ClientEvents];

export interface ComponentContext {
  readonly interaction: MessageComponentInteraction<'cached'>;
  readonly module: ModuleContext;
  readonly guildConfig: GuildConfig;
  /** Parts of the custom id after `module:id:`. */
  readonly data: readonly string[];
  /** Whether the clicker has at least this access level, for buttons open to some members only. */
  readonly canUse: (level: AccessLevel) => boolean;
}

/** Handles buttons and select menus whose custom id is `<module>:<id>[:data...]`. */
export interface ComponentHandler {
  id: string;
  access?: AccessLevel;
  handle(ctx: ComponentContext): Promise<void>;
}

/**
 * A message that talks to the bot without being a command: "@Bot <text>"
 * where <text> is not a command name, or a reply to one of the bot's messages.
 */
export interface ConversationInput {
  readonly message: Message<true>;
  readonly member: GuildMember;
  /** The text without the leading bot mention. */
  readonly text: string;
  /** The bot's message this one replies to, if any. */
  readonly repliedTo: Message<true> | null;
  readonly guildConfig: GuildConfig;
  readonly isOwner: boolean;
  /** How to address the author (persona). */
  readonly addressAs: string;
}

export interface Job {
  name: string;
  intervalMs: number;
  /** Run once right after the bot is ready. */
  runOnStart?: boolean;
  run(ctx: ModuleContext): void | Promise<void>;
}

/** A self-contained feature (SPEC §17.2). Create with `defineModule`. */
export interface ModuleDefinition {
  /** Internal id: folder name, database keys, logs. Users never see it. */
  name: string;
  /** Name shown to users in /help, /menu, /status and /setup, e.g. "Musik". Defaults to `name`. */
  label?: string;
  /** One emoji shown before the label, e.g. "🎵". */
  emoji?: string;
  /** One line for users, in Indonesian. */
  description: string;
  /** Gateway intents this module needs; the bot requests the union of all modules. */
  intents?: readonly GatewayIntentBits[];
  partials?: readonly Partials[];
  /** Bot permissions this module needs; used for the invite URL and /status checks. */
  permissions?: readonly bigint[];
  /**
   * Env variables this module needs. If they are missing the module is
   * switched off (and /status says why); if they are present but invalid the
   * bot refuses to start.
   */
  env?: z.ZodObject;
  /** Per-guild settings stored in `guild_modules.settings_json`. */
  settings?: z.ZodType;
  /** Enabled for a guild until an admin switches it off. Default: true. */
  defaultEnabled?: boolean;
  /** Cannot be switched off (framework module only). */
  alwaysEnabled?: boolean;
  migrations?: readonly Migration[];
  commands?: readonly BotCommand[];
  events?: readonly AnyEventHandler[];
  components?: readonly ComponentHandler[];
  jobs?: readonly Job[];
  /**
   * Answers messages that talk to the bot (see `ConversationInput`). Return
   * true when handled; otherwise the next module is asked and, for a mention,
   * the bot falls back to its greeting. Asked only while the module is on.
   */
  conversation?(ctx: ModuleContext, input: ConversationInput): Promise<boolean>;
  /** Called once after the database is ready; subscribe to bus events here. */
  init?(ctx: ModuleContext): void | Promise<void>;
  /** Called on shutdown, before the client disconnects. */
  dispose?(ctx: ModuleContext): void | Promise<void>;
}
