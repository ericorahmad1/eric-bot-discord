/**
 * Test helpers for modules: an in-memory migrated database, a fake
 * CommandContext that records replies, and a controllable clock. Discord
 * objects are minimal stand-ins; pass your own via `overrides` when a test
 * needs more of them.
 */
import type { Client, Guild, GuildBasedChannel, GuildMember, Role, User } from 'discord.js';
import type { AccessLevel, CommandContext, ReplyOptions, ReplyPayload } from '../commands/types.js';
import { ResolvedOptions, type ResolvedOption } from '../commands/context.js';
import { addressFor } from '../persona/persona.js';
import { defineBotConfig, type BotConfig } from '../config/bot-config.js';
import type { BaseEnv } from '../config/env.js';
import { openDatabase, type Db } from '../database/connection.js';
import { coreMigrations } from '../database/core-migrations.js';
import { GuildRepository, type GuildConfig } from '../database/guild-repository.js';
import { runMigrations } from '../database/migrator.js';
import { EventBus } from '../module/event-bus.js';
import { FRAMEWORK_MIGRATIONS } from '../module/registry.js';
import type { ModuleContext, ModuleDefinition } from '../module/types.js';
import { createSilentLogger } from '../utils/logger.js';

export const TEST_GUILD_ID = '100000000000000001';
export const TEST_USER_ID = '200000000000000001';
export const TEST_OWNER_ID = '300000000000000001';

/** Arrow-function properties so `clock.now` can be passed around as a function. */
export interface FakeClock {
  now: () => number;
  advance: (ms: number) => void;
  set: (ms: number) => void;
}

export function createFakeClock(start = Date.UTC(2026, 0, 1)): FakeClock {
  let current = start;
  return {
    now: () => current,
    advance: (ms) => {
      current += ms;
    },
    set: (ms) => {
      current = ms;
    },
  };
}

/** In-memory database with framework tables plus the given modules' migrations. */
export function createTestDb(modules: readonly ModuleDefinition[] = []): Db {
  const db = openDatabase(':memory:');
  runMigrations(db, [
    { module: FRAMEWORK_MIGRATIONS, migrations: coreMigrations },
    ...modules.map((module) => ({ module: module.name, migrations: module.migrations ?? [] })),
  ]);
  return db;
}

export function createTestEnv(overrides: Partial<BaseEnv> = {}): BaseEnv {
  return {
    NODE_ENV: 'development',
    LOG_LEVEL: 'info',
    DISCORD_TOKEN: 'x'.repeat(60),
    DISCORD_CLIENT_ID: '400000000000000001',
    DEV_GUILD_ID: TEST_GUILD_ID,
    OWNER_IDS: [TEST_OWNER_ID],
    ALLOWED_GUILD_IDS: [],
    BACKUP_DIR: './data/test-backups',
    ...overrides,
  };
}

export interface TestModuleContextOptions {
  db?: Db;
  botConfig?: BotConfig;
  moduleEnv?: Record<string, unknown>;
  enabled?: boolean;
}

export function createTestModuleContext(
  module: ModuleDefinition,
  options: TestModuleContextOptions = {},
): ModuleContext {
  const db = options.db ?? createTestDb([module]);
  const guilds = new GuildRepository(db);
  const logger = createSilentLogger();
  return {
    name: module.name,
    client: {} as Client,
    db,
    logger,
    bus: new EventBus(logger),
    botConfig: options.botConfig ?? defineBotConfig({ id: 'test-bot', displayName: 'Test Bot' }),
    env: createTestEnv(),
    moduleEnv: options.moduleEnv ?? {},
    guilds,
    isEnabled: () => options.enabled ?? true,
    handlesGuild: () => true,
    settings: <T>(guildId: string) =>
      (module.settings
        ? module.settings.parse(guilds.getModuleSettings(guildId, module.name))
        : {}) as T,
    saveSettings: (guildId, settings) =>
      guilds.setModuleSettings(guildId, module.name, settings, true),
  };
}

export interface RecordedReply {
  payload: ReplyPayload;
  ephemeral: boolean;
}

export interface TestCommandContext extends CommandContext {
  readonly replies: RecordedReply[];
  readonly deferred: boolean;
}

export interface TestContextOptions {
  module: ModuleContext;
  options?: Record<string, ResolvedOption>;
  guildConfig?: Partial<GuildConfig>;
  source?: 'slash' | 'prefix';
  userId?: string;
  /** Caller's display name (default "Tester"); owners get `persona.ownerTitle` instead. */
  displayName?: string;
  /** Caller's access level for `ctx.canUse` (default `everyone`; owners always pass). */
  access?: AccessLevel;
  commandName?: string;
  overrides?: Partial<
    Pick<CommandContext, 'client' | 'guild' | 'member' | 'user' | 'channel' | 'message'>
  >;
}

const ACCESS_RANK: Record<AccessLevel, number> = { everyone: 0, mod: 1, admin: 2, owner: 3 };

/** A CommandContext that records every reply instead of talking to Discord. */
export function createTestContext(options: TestContextOptions): TestCommandContext {
  const userId = options.userId ?? TEST_USER_ID;
  const replies: RecordedReply[] = [];
  let deferred = false;
  const guildConfig = options.module.guilds.ensure(TEST_GUILD_ID, 'Test Guild', { prefix: '!' });
  const user = { id: userId, username: 'tester', bot: false } as unknown as User;
  const owners = options.module.env.OWNER_IDS;
  const displayName = options.displayName ?? 'Tester';
  return {
    source: options.source ?? 'slash',
    message: options.overrides?.message ?? null,
    client: (options.overrides?.client ?? {}) as Client<true>,
    guild:
      options.overrides?.guild ?? ({ id: TEST_GUILD_ID, name: 'Test Guild' } as unknown as Guild),
    member: options.overrides?.member ?? ({ id: userId, user } as unknown as GuildMember),
    user: options.overrides?.user ?? user,
    channel: options.overrides?.channel ?? null,
    guildConfig: { ...guildConfig, ...options.guildConfig },
    botConfig: options.module.botConfig,
    module: options.module,
    logger: options.module.logger,
    options: new ResolvedOptions(new Map(Object.entries(options.options ?? {}))),
    commandName: options.commandName ?? 'test',
    isOwner: owners.includes(userId),
    addressAs: addressFor({ id: userId, displayName }, owners, options.module.botConfig.persona),
    canUse: (level: AccessLevel) =>
      owners.includes(userId) || ACCESS_RANK[options.access ?? 'everyone'] >= ACCESS_RANK[level],
    replies,
    get deferred() {
      return deferred;
    },
    defer() {
      deferred = true;
      return Promise.resolve();
    },
    reply(payload: ReplyPayload, replyOptions?: ReplyOptions) {
      replies.push({ payload, ephemeral: replyOptions?.ephemeral ?? false });
      return Promise.resolve();
    },
  };
}

/** Shorthand builders for `createTestContext({ options })`. */
export const opt = {
  string: (value: string): ResolvedOption => ({ type: 'string', value }),
  integer: (value: number): ResolvedOption => ({ type: 'integer', value }),
  number: (value: number): ResolvedOption => ({ type: 'number', value }),
  boolean: (value: boolean): ResolvedOption => ({ type: 'boolean', value }),
  user: (user: User, member: GuildMember | null = null): ResolvedOption => ({
    type: 'user',
    user,
    member,
  }),
  role: (role: Role): ResolvedOption => ({ type: 'role', role }),
  channel: (channel: GuildBasedChannel): ResolvedOption => ({ type: 'channel', channel }),
};

/** Text of a recorded reply: its content, or the description of its first embed. */
export function replyText(reply: RecordedReply | undefined): string {
  if (!reply) return '';
  if (typeof reply.payload === 'string') return reply.payload;
  if (reply.payload.content) return reply.payload.content;
  const embed = reply.payload.embeds?.[0];
  if (!embed) return '';
  const data = 'toJSON' in embed ? embed.toJSON() : embed;
  return data.description ?? data.title ?? '';
}
