import type { Guild, GuildMember } from 'discord.js';
import type { AccessLevel } from '../commands/types.js';
import type { GuildConfig } from '../database/guild-repository.js';
import type { ModuleRegistry, ModuleState } from '../module/registry.js';

/** What the built-in `core` module needs from the running bot. Provided by createBot. */
export interface BotRuntime {
  readonly registry: ModuleRegistry;
  readonly startedAt: number;
  readonly mode: 'development' | 'production';
  readonly version: string;
  moduleState(guildId: string, module: string): ModuleState;
  /** Persists the switch, re-registers the guild's slash commands and notifies modules. */
  setModuleEnabled(guild: Guild, module: string, enabled: boolean): Promise<void>;
  syncGuildCommands(guild: Guild): Promise<number>;
  canUse(level: AccessLevel, member: GuildMember, guildConfig: GuildConfig): boolean;
}

export type RuntimeProvider = () => BotRuntime;
