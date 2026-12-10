import { EmbedBuilder } from 'discord.js';
import type { BotConfig } from '../config/bot-config.js';

export const COLORS = {
  success: 0x57f287,
  warning: 0xfee75c,
  error: 0xed4245,
} as const;

/** Neutral embed in the bot's accent color. */
export function infoEmbed(
  botConfig: Pick<BotConfig, 'embedColor'>,
  title?: string,
  description?: string,
): EmbedBuilder {
  const embed = new EmbedBuilder().setColor(botConfig.embedColor);
  if (title) embed.setTitle(title);
  if (description) embed.setDescription(description);
  return embed;
}

export function successEmbed(description: string, title?: string): EmbedBuilder {
  const embed = new EmbedBuilder().setColor(COLORS.success).setDescription(`✅ ${description}`);
  if (title) embed.setTitle(title);
  return embed;
}

export function warningEmbed(description: string, title?: string): EmbedBuilder {
  const embed = new EmbedBuilder().setColor(COLORS.warning).setDescription(`⚠️ ${description}`);
  if (title) embed.setTitle(title);
  return embed;
}

export function errorEmbed(description: string, title?: string): EmbedBuilder {
  const embed = new EmbedBuilder().setColor(COLORS.error).setDescription(`❌ ${description}`);
  if (title) embed.setTitle(title);
  return embed;
}

/** Splits long text into Discord-sized chunks (2000 chars), preferring line breaks. */
export function chunkText(text: string, size = 2000): string[] {
  const chunks: string[] = [];
  let rest = text;
  while (rest.length > size) {
    let cut = rest.lastIndexOf('\n', size);
    if (cut < size / 2) cut = size;
    chunks.push(rest.slice(0, cut));
    rest = rest.slice(cut).replace(/^\n/, '');
  }
  if (rest.length > 0) chunks.push(rest);
  return chunks;
}
