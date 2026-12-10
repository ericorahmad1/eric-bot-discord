import { GatewayIntentBits, type Partials } from 'discord.js';
import { cleanEnv, EnvError } from '../config/env.js';
import type { BotCommand } from '../commands/types.js';
import type { MigrationSet } from '../database/migrator.js';
import type { ModuleDefinition } from './types.js';

/** Migration namespace of the framework tables; no module may use this name. */
export const FRAMEWORK_MIGRATIONS = 'framework';

/** Intents the framework itself needs (slash + prefix commands). */
const BASE_INTENTS = [
  GatewayIntentBits.Guilds,
  GatewayIntentBits.GuildMessages,
  GatewayIntentBits.MessageContent,
];

export interface CommandEntry {
  module: string;
  command: BotCommand;
}

export type ModuleState = 'enabled' | 'disabled' | 'unavailable';

/**
 * Knows every registered module: validates them, decides which ones can run
 * (env present) and derives intents, permissions, migrations and the command
 * index from the list. Holds no guild state itself.
 */
export class ModuleRegistry {
  readonly modules: readonly ModuleDefinition[];
  private readonly unavailable = new Map<string, string>();
  private readonly moduleEnv = new Map<string, Record<string, unknown>>();
  private readonly commandIndex = new Map<string, CommandEntry>();

  constructor(modules: readonly ModuleDefinition[], env: NodeJS.ProcessEnv = process.env) {
    this.modules = modules;
    const names = new Set<string>();
    const fatal: string[] = [];
    const cleaned = cleanEnv(env);

    for (const module of modules) {
      if (module.name === FRAMEWORK_MIGRATIONS)
        throw new Error(`Module name "${module.name}" is reserved`);
      if (names.has(module.name)) throw new Error(`Module "${module.name}" is registered twice`);
      names.add(module.name);
      this.indexCommands(module);
      fatal.push(...this.evaluateEnv(module, cleaned));
    }
    if (fatal.length > 0)
      throw new EnvError('Invalid module environment. Check your .env file.', fatal);
  }

  private indexCommands(module: ModuleDefinition): void {
    for (const command of module.commands ?? []) {
      for (const name of [command.name, ...(command.aliases ?? [])]) {
        const existing = this.commandIndex.get(name);
        if (existing) {
          throw new Error(
            `Command "${name}" of module "${module.name}" clashes with module "${existing.module}"`,
          );
        }
        this.commandIndex.set(name, { module: module.name, command });
      }
    }
    const ids = new Set<string>();
    for (const component of module.components ?? []) {
      if (ids.has(component.id))
        throw new Error(`Component "${component.id}" defined twice in "${module.name}"`);
      ids.add(component.id);
    }
  }

  /** Returns fatal issues; marks the module unavailable when its env is simply missing. */
  private evaluateEnv(module: ModuleDefinition, cleaned: Record<string, string>): string[] {
    if (!module.env) {
      this.moduleEnv.set(module.name, {});
      return [];
    }
    const keys = Object.keys(module.env.shape);
    const input = Object.fromEntries(
      keys.filter((key) => key in cleaned).map((key) => [key, cleaned[key]]),
    );
    const result = module.env.safeParse(input);
    if (result.success) {
      this.moduleEnv.set(module.name, result.data);
      return [];
    }
    const missing = new Set<string>();
    const invalid: string[] = [];
    for (const issue of result.error.issues) {
      const key = String(issue.path[0] ?? '');
      if (key && !(key in cleaned)) missing.add(key);
      else invalid.push(`${module.name}: ${issue.path.join('.')}: ${issue.message}`);
    }
    if (invalid.length > 0) return invalid;
    this.unavailable.set(module.name, `${[...missing].join(', ')} belum diisi`);
    return [];
  }

  isAvailable(name: string): boolean {
    return this.get(name) !== undefined && !this.unavailable.has(name);
  }

  unavailableReason(name: string): string | undefined {
    return this.unavailable.get(name);
  }

  get(name: string): ModuleDefinition | undefined {
    return this.modules.find((module) => module.name === name);
  }

  getModuleEnv(name: string): Record<string, unknown> {
    return this.moduleEnv.get(name) ?? {};
  }

  /** Available modules in registration order. */
  available(): ModuleDefinition[] {
    return this.modules.filter((module) => this.isAvailable(module.name));
  }

  findCommand(name: string): CommandEntry | undefined {
    return this.commandIndex.get(name.toLowerCase());
  }

  intents(): GatewayIntentBits[] {
    const set = new Set<GatewayIntentBits>(BASE_INTENTS);
    for (const module of this.available())
      for (const intent of module.intents ?? []) set.add(intent);
    return [...set];
  }

  partials(): Partials[] {
    const set = new Set<Partials>();
    for (const module of this.available())
      for (const partial of module.partials ?? []) set.add(partial);
    return [...set];
  }

  permissions(modules: readonly ModuleDefinition[] = this.available()): bigint {
    let bits = 0n;
    for (const module of modules) for (const flag of module.permissions ?? []) bits |= flag;
    return bits;
  }

  /** Module migrations in registration order (framework migrations are added by the caller). */
  migrationSets(): MigrationSet[] {
    return this.available()
      .filter((module) => (module.migrations?.length ?? 0) > 0)
      .map((module) => ({ module: module.name, migrations: module.migrations ?? [] }));
  }

  /** Effective switch for a guild: always-on, then unavailable, then stored choice, then default. */
  stateFor(name: string, stored: boolean | null): ModuleState {
    const module = this.get(name);
    if (!module || !this.isAvailable(name)) return 'unavailable';
    if (module.alwaysEnabled) return 'enabled';
    return (stored ?? module.defaultEnabled ?? true) ? 'enabled' : 'disabled';
  }
}
