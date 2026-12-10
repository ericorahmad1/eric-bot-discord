import { infoEmbed, type BotConfig } from '#core';

export function greetingEmbed(botConfig: BotConfig, text: string, count: number) {
  return infoEmbed(botConfig, undefined, text).setFooter({ text: `Sapaan ke-${count}` });
}
