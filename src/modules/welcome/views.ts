import type { BotConfig } from '#core';
import { EmbedBuilder, type MessageCreateOptions } from 'discord.js';
import { renderTemplate, type MessageKind, type TemplateValues } from './template.js';

export interface MessageInput extends TemplateValues {
  /** The member's avatar, shown next to the text. */
  avatarUrl: string;
  /** The server icon, shown in DMs so the member knows where it comes from. */
  serverIconUrl: string | null;
}

/**
 * The message for one kind. Only the welcome pings, and only the new member:
 * mentions inside an embed do not notify, so the mention is also the content.
 */
export function buildMessage(
  botConfig: Pick<BotConfig, 'embedColor'>,
  kind: MessageKind,
  text: string,
  input: MessageInput,
): MessageCreateOptions & { embeds: EmbedBuilder[] } {
  const embed = new EmbedBuilder()
    .setColor(botConfig.embedColor)
    .setDescription(renderTemplate(text, input).slice(0, 4096) || '​');
  if (kind === 'dm') {
    embed.setAuthor({
      name: input.server,
      ...(input.serverIconUrl ? { iconURL: input.serverIconUrl } : {}),
    });
  } else {
    embed.setThumbnail(input.avatarUrl);
  }
  if (kind === 'welcome') {
    return {
      content: `<@${input.userId}>`,
      embeds: [embed],
      allowedMentions: { users: [input.userId] },
    };
  }
  return { embeds: [embed], allowedMentions: { parse: [] } };
}
