import {
  DiscordAPIError,
  MessageFlags,
  RESTJSONErrorCodes,
  type ChatInputCommandInteraction,
} from 'discord.js';
import { warningEmbed } from '../ui/embeds.js';
import type { Logger } from '../utils/logger.js';

/**
 * Discord shows "The application did not respond" when nobody acknowledges a
 * slash command within 3 seconds. Dev and prod share one application, so each
 * process waits this long on the other's guilds and answers only if the other
 * process has not (it is down for maintenance). Commands that need more than
 * ~2 seconds must call `ctx.defer()` first.
 */
export const FALLBACK_DELAY_MS = 2_300;

const ALREADY_HANDLED = new Set<number | string>([
  RESTJSONErrorCodes.InteractionHasAlreadyBeenAcknowledged,
  RESTJSONErrorCodes.UnknownInteraction,
]);

export function isAlreadyHandled(error: unknown): boolean {
  return error instanceof DiscordAPIError && ALREADY_HANDLED.has(error.code);
}

export interface FallbackOptions {
  message: string;
  logger: Logger;
  delayMs?: number;
  sleep?: (ms: number) => Promise<void>;
}

export function createFallbackResponder(options: FallbackOptions) {
  const sleep =
    options.sleep ?? ((ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms)));
  return async (interaction: ChatInputCommandInteraction): Promise<void> => {
    await sleep(options.delayMs ?? FALLBACK_DELAY_MS);
    try {
      await interaction.reply({
        embeds: [warningEmbed(options.message)],
        flags: MessageFlags.Ephemeral,
      });
      options.logger.info(
        { guildId: interaction.guildId, command: interaction.commandName },
        'answered for the other process (it looks down)',
      );
    } catch (error) {
      if (!isAlreadyHandled(error)) throw error;
    }
  };
}
