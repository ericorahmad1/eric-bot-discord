import type { EmbedBuilder, GuildMember } from 'discord.js';
import type { BotCommand } from '../commands/types.js';
import type { BotConfig } from '../config/bot-config.js';
import type { GuildConfig } from '../database/guild-repository.js';
import { moduleTitle } from '../module/define.js';
import type { ModuleDefinition } from '../module/types.js';
import { infoEmbed } from '../ui/embeds.js';
import type { BotRuntime } from './runtime.js';

export interface CommandLine {
  usage: string;
  description: string;
}

/** Commands (and subcommands) of a module that this member may run. */
export function visibleCommands(
  module: ModuleDefinition,
  runtime: BotRuntime,
  member: GuildMember,
  guildConfig: GuildConfig,
): CommandLine[] {
  const lines: CommandLine[] = [];
  const add = (command: BotCommand) => {
    const parentLevel = command.access ?? 'everyone';
    if (command.subcommands) {
      for (const sub of command.subcommands) {
        if (runtime.canUse(sub.access ?? parentLevel, member, guildConfig)) {
          lines.push({ usage: `/${command.name} ${sub.name}`, description: sub.description });
        }
      }
    } else if (runtime.canUse(parentLevel, member, guildConfig)) {
      lines.push({ usage: `/${command.name}`, description: command.description });
    }
  };
  for (const command of module.commands ?? []) add(command);
  return lines;
}

export function moduleCommandsEmbed(
  module: ModuleDefinition,
  lines: readonly CommandLine[],
  botConfig: BotConfig,
): EmbedBuilder {
  const body =
    lines.length > 0
      ? lines.map((line) => `\`${line.usage}\` — ${line.description}`).join('\n')
      : '_Tidak ada perintah yang bisa kamu pakai di modul ini._';
  return infoEmbed(botConfig, moduleTitle(module), `${module.description}\n\n${body}`);
}

export function formatDuration(ms: number): string {
  const total = Math.floor(ms / 1000);
  const days = Math.floor(total / 86_400);
  const hours = Math.floor((total % 86_400) / 3_600);
  const minutes = Math.floor((total % 3_600) / 60);
  const parts = [days ? `${days}h` : '', hours ? `${hours}j` : '', `${minutes}m`].filter(Boolean);
  return parts.join(' ');
}
