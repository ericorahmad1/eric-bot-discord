import {
  ApplicationCommandOptionType,
  ApplicationCommandType,
  PermissionFlagsBits,
  type APIApplicationCommandBasicOption,
  type APIApplicationCommandSubcommandOption,
  type RESTPostAPIChatInputApplicationCommandsJSONBody,
} from 'discord.js';
import type { BotConfig } from '../config/bot-config.js';
import { minAccess } from './access.js';
import type { AccessLevel, BotCommand, CommandOption } from './types.js';

const OPTION_TYPE = {
  string: ApplicationCommandOptionType.String,
  integer: ApplicationCommandOptionType.Integer,
  number: ApplicationCommandOptionType.Number,
  boolean: ApplicationCommandOptionType.Boolean,
  user: ApplicationCommandOptionType.User,
  role: ApplicationCommandOptionType.Role,
  channel: ApplicationCommandOptionType.Channel,
} as const;

function buildOption(option: CommandOption): APIApplicationCommandBasicOption {
  const json: Record<string, unknown> = {
    type: OPTION_TYPE[option.type],
    name: option.name,
    description: option.description,
    required: option.required ?? false,
  };
  if (option.choices) json.choices = option.choices;
  if (option.minValue !== undefined) json.min_value = option.minValue;
  if (option.maxValue !== undefined) json.max_value = option.maxValue;
  if (option.maxLength !== undefined) json.max_length = option.maxLength;
  return json as unknown as APIApplicationCommandBasicOption;
}

/** Required options must come before optional ones in Discord's API. */
function sortOptions(options: readonly CommandOption[] = []): CommandOption[] {
  return [...options].sort((a, b) => Number(b.required ?? false) - Number(a.required ?? false));
}

/** Lowest level that can use at least one part of the command. */
export function commandEntryLevel(command: BotCommand): AccessLevel {
  const own = command.access ?? 'everyone';
  if (!command.subcommands) return own;
  return minAccess(command.subcommands.map((sub) => sub.access ?? own));
}

/**
 * Hides staff commands from regular members in Discord's picker. Only used
 * when Discord permissions are trusted; otherwise everything stays visible and
 * the runtime access check decides (admin roles may lack these permissions).
 */
function defaultPermissions(level: AccessLevel, botConfig: BotConfig): string | null {
  if (!botConfig.access.trustDiscordPermissions) return null;
  switch (level) {
    case 'everyone':
      return null;
    case 'mod':
      return PermissionFlagsBits.ModerateMembers.toString();
    case 'admin':
      return PermissionFlagsBits.ManageGuild.toString();
    case 'owner':
      return PermissionFlagsBits.Administrator.toString();
  }
}

export function buildSlashCommand(
  command: BotCommand,
  botConfig: BotConfig,
): RESTPostAPIChatInputApplicationCommandsJSONBody {
  const options = command.subcommands
    ? command.subcommands.map<APIApplicationCommandSubcommandOption>((sub) => ({
        type: ApplicationCommandOptionType.Subcommand,
        name: sub.name,
        description: sub.description,
        options: sortOptions(sub.options).map(buildOption),
      }))
    : sortOptions(command.options).map(buildOption);
  return {
    type: ApplicationCommandType.ChatInput,
    name: command.name,
    description: command.description,
    options,
    default_member_permissions: defaultPermissions(commandEntryLevel(command), botConfig),
  };
}
