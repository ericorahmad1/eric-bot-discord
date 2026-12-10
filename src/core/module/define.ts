import type { ClientEvents } from 'discord.js';
import type { BotCommand, BotSubcommand } from '../commands/types.js';
import type { Migration } from '../database/migrator.js';
import type {
  AnyEventHandler,
  ComponentHandler,
  EventHandler,
  Job,
  ModuleDefinition,
} from './types.js';

const NAME = /^[a-z][a-z0-9-]{1,31}$/;

/** Declares a module. Validates the shape early so mistakes fail at startup, not at runtime. */
export function defineModule(definition: ModuleDefinition): ModuleDefinition {
  if (!NAME.test(definition.name)) {
    throw new Error(`Module name "${definition.name}" must match ${NAME}`);
  }
  return Object.freeze({ ...definition });
}

export function defineCommand<T extends BotCommand>(command: T): T {
  return command;
}

export function defineSubcommand(command: BotSubcommand): BotSubcommand {
  return command;
}

export function defineEvent<K extends keyof ClientEvents>(
  event: K,
  handle: EventHandler<K>['handle'],
): AnyEventHandler {
  return { event, handle } as unknown as AnyEventHandler;
}

export function defineComponent(handler: ComponentHandler): ComponentHandler {
  return handler;
}

export function defineJob(job: Job): Job {
  return job;
}

export function defineMigration(migration: Migration): Migration {
  return migration;
}

/** Builds a component custom id: `<module>:<id>[:data...]` (max 100 characters). */
export function componentId(module: string, id: string, ...data: (string | number)[]): string {
  const value = [module, id, ...data.map(String)].join(':');
  if (value.length > 100) throw new Error(`Custom id too long: ${value}`);
  return value;
}

/** How a module is named to users: "🎵 Musik". Never shows the internal name when a label exists. */
export function moduleTitle(module: Pick<ModuleDefinition, 'name' | 'label' | 'emoji'>): string {
  const label = module.label ?? module.name;
  return module.emoji ? `${module.emoji} ${label}` : label;
}
