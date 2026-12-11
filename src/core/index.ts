/**
 * Public API of the shared framework. Modules import only from here
 * (`import { defineModule } from '#core'`), never from files inside src/core.
 */
export { createBot, runBot, type BotHandle, type CreateBotOptions } from './bot/create-bot.js';
export { defineBotConfig, type BotConfig, type BotConfigInput } from './config/bot-config.js';
export {
  addressFor,
  mentionGreeting,
  selfRef,
  timeOfDayGreeting,
  type Addressee,
} from './persona/persona.js';
export type { BaseEnv } from './config/env.js';
export type {
  AccessLevel,
  BotCommand,
  BotSubcommand,
  CommandContext,
  CommandOption,
  CommandOptions,
  OptionType,
  ReplyOptions,
  ReplyPayload,
} from './commands/types.js';
export { ACCESS_LABEL } from './commands/access.js';
export type { Db } from './database/connection.js';
export type { GuildConfig, AiMode } from './database/guild-repository.js';
export type { Migration } from './database/migrator.js';
export { EventBus, type BusEvents } from './module/event-bus.js';
export {
  componentId,
  moduleTitle,
  defineCommand,
  defineComponent,
  defineEvent,
  defineJob,
  defineMigration,
  defineModule,
  defineSubcommand,
} from './module/define.js';
export type {
  ComponentContext,
  ComponentHandler,
  ConversationInput,
  AnyEventHandler,
  EventHandler,
  Job,
  ModuleContext,
  ModuleDefinition,
} from './module/types.js';
export {
  COLORS,
  chunkText,
  errorEmbed,
  infoEmbed,
  successEmbed,
  warningEmbed,
} from './ui/embeds.js';
export { describeDuration, parseDuration } from './utils/duration.js';
export type { Logger } from './utils/logger.js';
