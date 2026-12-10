import { readFileSync } from 'node:fs';
import { Client, type Guild } from 'discord.js';
import { createCoreModule } from '../builtin/index.js';
import type { BotRuntime } from '../builtin/runtime.js';
import { SAFE_MENTIONS } from '../commands/context.js';
import { CommandRouter } from '../commands/router.js';
import { buildSlashCommand } from '../commands/slash.js';
import type { BotConfig } from '../config/bot-config.js';
import { EnvError, loadDotEnv, parseBaseEnv, type BaseEnv } from '../config/env.js';
import { backupDatabase, latestBackupTime } from '../database/backup.js';
import { openDatabase, type Db } from '../database/connection.js';
import { coreMigrations } from '../database/core-migrations.js';
import { GuildRepository } from '../database/guild-repository.js';
import { pendingMigrations, runMigrations } from '../database/migrator.js';
import { EventBus } from '../module/event-bus.js';
import { FRAMEWORK_MIGRATIONS, ModuleRegistry, type ModuleState } from '../module/registry.js';
import type { ModuleContext, ModuleDefinition } from '../module/types.js';
import { Scheduler, type ScheduledTask } from '../scheduler/scheduler.js';
import { createLogger, type Logger } from '../utils/logger.js';
import { Dispatcher } from './dispatcher.js';
import { createFallbackResponder } from './fallback.js';
import { createGuildFilter, isAllowedGuild } from './guild-filter.js';

const HOUR = 3_600_000;
const BACKUP_KEEP = 7;

export interface CreateBotOptions {
  config: BotConfig;
  /** Feature modules in the order they should start. The `core` module is added automatically. */
  modules: readonly ModuleDefinition[];
  env?: NodeJS.ProcessEnv;
}

export interface BotHandle {
  readonly client: Client;
  readonly db: Db;
  readonly env: BaseEnv;
  readonly logger: Logger;
  readonly registry: ModuleRegistry;
  /** Logs in to Discord. */
  start(): Promise<void>;
  /** Graceful shutdown: jobs → modules → Discord → database. Safe to call twice. */
  stop(reason: string): Promise<void>;
}

function readVersion(): string {
  try {
    const raw = readFileSync(new URL('../../../package.json', import.meta.url), 'utf8');
    return (JSON.parse(raw) as { version?: string }).version ?? 'unknown';
  } catch {
    return 'unknown';
  }
}

export function inviteUrl(clientId: string, permissions: bigint): string {
  return `https://discord.com/oauth2/authorize?client_id=${clientId}&scope=bot+applications.commands&permissions=${permissions}`;
}

function hasFrameworkTables(db: Db): boolean {
  const row = db
    .prepare<[], { count: number }>(
      "SELECT count(*) AS count FROM sqlite_master WHERE type = 'table' AND name = 'guild_configs'",
    )
    .get();
  return (row?.count ?? 0) > 0;
}

export async function createBot(options: CreateBotOptions): Promise<BotHandle> {
  const { config } = options;
  const source = options.env ?? process.env;
  const env = parseBaseEnv(source);
  const logger = createLogger({
    level: env.LOG_LEVEL,
    pretty: env.NODE_ENV === 'development',
    bot: config.id,
  });

  // The core module needs the runtime, but the runtime is built from the registry that contains it.
  const runtimeRef: { current?: BotRuntime } = {};
  const getRuntime = (): BotRuntime => {
    if (!runtimeRef.current) throw new Error('Bot runtime used before it was ready');
    return runtimeRef.current;
  };
  const core = createCoreModule(options.modules, getRuntime, {
    allowPrefixToggle: config.prefix.allowToggle,
  });
  const registry = new ModuleRegistry([core, ...options.modules], source);
  for (const module of registry.modules) {
    const reason = registry.unavailableReason(module.name);
    if (reason)
      logger.warn({ module: module.name, reason }, 'module disabled: missing configuration');
  }

  // Database and migrations (backup first when an existing database is about to change).
  const dbPath =
    env.DATABASE_PATH ?? `./data/${config.id}${env.NODE_ENV === 'development' ? '.dev' : ''}.db`;
  const db = openDatabase(dbPath);
  const sets = [
    { module: FRAMEWORK_MIGRATIONS, migrations: coreMigrations },
    ...registry.migrationSets(),
  ];
  const pending = pendingMigrations(db, sets);
  if (pending.length > 0 && hasFrameworkTables(db)) {
    const file = await backupDatabase(db, {
      dir: env.BACKUP_DIR,
      prefix: config.id,
      keep: BACKUP_KEEP,
      label: 'pre-migration',
    });
    logger.info({ file }, 'backup taken before migrations');
  }
  for (const applied of runMigrations(db, sets)) logger.info(applied, 'migration applied');

  const guilds = new GuildRepository(db);
  const bus = new EventBus(logger.child({ component: 'bus' }));
  const client = new Client({
    intents: registry.intents(),
    partials: registry.partials(),
    allowedMentions: SAFE_MENTIONS,
  });
  const handlesGuild = createGuildFilter({ mode: env.NODE_ENV, devGuildId: env.DEV_GUILD_ID });

  const moduleState = (guildId: string, name: string): ModuleState =>
    registry.stateFor(name, guilds.getModuleEnabled(guildId, name));
  const isEnabled = (guildId: string, name: string) => moduleState(guildId, name) === 'enabled';

  const contexts = new Map<string, ModuleContext>();
  for (const module of registry.modules) {
    contexts.set(module.name, {
      name: module.name,
      client,
      db,
      logger: logger.child({ module: module.name }),
      bus,
      botConfig: config,
      env,
      moduleEnv: registry.getModuleEnv(module.name),
      guilds,
      isEnabled: (guildId) => isEnabled(guildId, module.name),
      handlesGuild: (guildId) => handlesGuild(guildId),
      settings: <T>(guildId: string) =>
        (module.settings
          ? module.settings.parse(guilds.getModuleSettings(guildId, module.name))
          : {}) as T,
      saveSettings: (guildId, settings) =>
        guilds.setModuleSettings(
          guildId,
          module.name,
          module.settings ? module.settings.parse(settings) : settings,
          module.defaultEnabled ?? true,
        ),
    });
  }
  const contextOf = (name: string): ModuleContext => {
    const ctx = contexts.get(name);
    if (!ctx) throw new Error(`Unknown module ${name}`);
    return ctx;
  };

  const notifyMonitor = async (text: string) => {
    if (!env.MONITOR_CHANNEL_ID || !client.isReady()) return;
    const channel = await client.channels.fetch(env.MONITOR_CHANNEL_ID).catch(() => null);
    if (channel?.isSendable())
      await channel.send({ content: text.slice(0, 1900) }).catch(() => undefined);
  };

  const router = new CommandRouter({
    registry,
    guilds,
    botConfig: config,
    env,
    logger,
    bus,
    moduleContext: contextOf,
    isModuleEnabled: isEnabled,
    onError: (error, info) =>
      void notifyMonitor(
        `❗ \`${info.command}\` gagal di guild ${info.guildId} (kode ${info.errorId}): ${String(error)}`,
      ),
  });

  const syncGuildCommands = async (guild: Guild): Promise<number> => {
    const commands = registry
      .available()
      .filter((module) => isEnabled(guild.id, module.name))
      .flatMap((module) => module.commands ?? [])
      .map((command) => buildSlashCommand(command, config));
    await guild.commands.set(commands);
    return commands.length;
  };

  runtimeRef.current = {
    registry,
    startedAt: Date.now(),
    mode: env.NODE_ENV,
    version: readVersion(),
    moduleState,
    canUse: (level, member, guildConfig) => router.canUse(level, member, guildConfig),
    syncGuildCommands,
    async setModuleEnabled(guild, module, enabled) {
      guilds.setModuleEnabled(guild.id, module, enabled);
      await syncGuildCommands(guild);
      bus.emit('modules.changed', { guildId: guild.id, module, enabled });
    },
  };

  /** Production only, and only when ALLOWED_GUILD_IDS is set (SPEC §2). */
  const leaveIfUnlisted = async (guild: Guild): Promise<boolean> => {
    if (!config.autoLeaveUnlistedGuilds || env.NODE_ENV !== 'production') return false;
    if (isAllowedGuild(guild.id, env.ALLOWED_GUILD_IDS, env.DEV_GUILD_ID)) return false;
    logger.warn(
      { guildId: guild.id, guildName: guild.name },
      'leaving guild that is not in ALLOWED_GUILD_IDS',
    );
    await guild.leave();
    return true;
  };

  const prepareGuild = async (guild: Guild) => {
    if (await leaveIfUnlisted(guild)) return;
    guilds.ensure(guild.id, guild.name, { prefix: config.prefix.default });
    const count = await syncGuildCommands(guild);
    logger.info({ guildId: guild.id, guildName: guild.name, commands: count }, 'guild ready');
  };

  const scheduler = new Scheduler(logger.child({ component: 'scheduler' }));
  const tasks: ScheduledTask[] = registry.available().flatMap((module) =>
    (module.jobs ?? []).map((job) => ({
      name: `${module.name}.${job.name}`,
      intervalMs: job.intervalMs,
      runOnStart: job.runOnStart ?? false,
      run: () => job.run(contextOf(module.name)),
    })),
  );
  tasks.push({
    name: 'core.backup',
    intervalMs: 6 * HOUR,
    runOnStart: true,
    async run() {
      const last = latestBackupTime(env.BACKUP_DIR, config.id);
      if (last !== null && Date.now() - last < 24 * HOUR) return;
      const file = await backupDatabase(db, {
        dir: env.BACKUP_DIR,
        prefix: config.id,
        keep: BACKUP_KEEP,
      });
      logger.info({ file }, 'daily backup written');
    },
  });

  const dispatcher = new Dispatcher(client, handlesGuild, logger);
  dispatcher.on('clientReady', 'core', async (ready) => {
    logger.info(
      { user: ready.user.tag, mode: env.NODE_ENV, guilds: ready.guilds.cache.size },
      'connected to Discord',
    );
    logger.info(
      { url: inviteUrl(env.DISCORD_CLIENT_ID, registry.permissions()) },
      'invite URL (permissions of enabled modules)',
    );
    for (const guild of ready.guilds.cache.values()) {
      if (!handlesGuild(guild.id)) continue;
      await prepareGuild(guild).catch((error: unknown) =>
        logger.error({ err: error, guildId: guild.id }, 'guild setup failed'),
      );
    }
    scheduler.start(tasks);
  });
  dispatcher.on('guildCreate', 'core', (guild) => prepareGuild(guild));
  dispatcher.on('interactionCreate', 'core', async (interaction) => {
    if (interaction.isChatInputCommand()) await router.handleChatInput(interaction);
    else if (interaction.isMessageComponent()) await router.handleComponent(interaction);
  });
  dispatcher.on('messageCreate', 'core', (message) => router.handleMessage(message));
  const fallback = createFallbackResponder({ message: config.persona.maintenanceMessage, logger });
  dispatcher.onOtherGuilds('interactionCreate', 'core', async (interaction) => {
    if (interaction.isChatInputCommand()) await fallback(interaction);
  });
  for (const module of registry.available()) {
    const ctx = contextOf(module.name);
    for (const handler of module.events ?? []) {
      dispatcher.on(
        handler.event,
        module.name,
        (...args: unknown[]) =>
          (handler.handle as (ctx: ModuleContext, ...rest: unknown[]) => unknown)(ctx, ...args),
        (guildId) => isEnabled(guildId, module.name),
      );
    }
  }
  dispatcher.attach();

  for (const module of registry.available()) await module.init?.(contextOf(module.name));

  let stopping: Promise<void> | null = null;
  const stop = (reason: string): Promise<void> => {
    stopping ??= (async () => {
      logger.info({ reason }, 'shutting down');
      scheduler.stop();
      for (const module of [...registry.available()].reverse()) {
        await Promise.resolve(module.dispose?.(contextOf(module.name))).catch((error: unknown) =>
          logger.error({ err: error, module: module.name }, 'module dispose failed'),
        );
      }
      await client.destroy();
      db.close();
      logger.info('stopped');
    })();
    return stopping;
  };

  return {
    client,
    db,
    env,
    logger,
    registry,
    async start() {
      try {
        await client.login(env.DISCORD_TOKEN);
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error);
        if (/disallowed intents/i.test(message)) {
          throw new Error(
            'Discord rejected the intents. Enable "Message Content Intent" and "Server Members Intent" ' +
              '(and "Presence Intent" if a module needs it) in the Developer Portal → Bot.',
            { cause: error },
          );
        }
        if (/token/i.test(message)) {
          throw new Error(
            'Discord rejected DISCORD_TOKEN. Copy a fresh token from the Developer Portal → Bot.',
            { cause: error },
          );
        }
        throw error;
      }
    },
    stop,
  };
}

/**
 * Entry point helper: loads `.env`, starts the bot, wires signals and turns
 * configuration errors into a readable message instead of a stack trace.
 */
export async function runBot(options: CreateBotOptions): Promise<void> {
  loadDotEnv();
  let bot: BotHandle;
  try {
    bot = await createBot(options);
  } catch (error) {
    if (error instanceof EnvError) {
      console.error(`\n${error.message}\n`);
      process.exitCode = 1;
      return;
    }
    throw error;
  }

  // Let the event loop drain instead of calling process.exit() right away: exiting while
  // sockets are still closing trips a libuv assertion on Windows. The timer is a safety net.
  const exitSoon = (code: number) => {
    process.exitCode = code;
    setTimeout(() => process.exit(code), 5_000).unref();
  };
  const shutdown = (reason: string, code: number) => {
    void bot.stop(reason).finally(() => exitSoon(code));
  };
  process.once('SIGINT', () => shutdown('SIGINT', 0));
  process.once('SIGTERM', () => shutdown('SIGTERM', 0));
  process.on('unhandledRejection', (reason) => {
    bot.logger.fatal({ err: reason }, 'unhandled promise rejection');
    shutdown('unhandledRejection', 1);
  });
  process.on('uncaughtException', (error) => {
    bot.logger.fatal({ err: error }, 'uncaught exception');
    shutdown('uncaughtException', 1);
  });

  try {
    await bot.start();
  } catch (error) {
    bot.logger.fatal({ err: error }, error instanceof Error ? error.message : 'login failed');
    await bot.stop('login failed');
    exitSoon(1);
  }
}
