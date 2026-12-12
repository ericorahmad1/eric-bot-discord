import { componentId, infoEmbed, type BotConfig } from '#core';
import {
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  PermissionFlagsBits,
  type MessageReplyOptions,
} from 'discord.js';

export const MODULE = 'codehelper';
export const THREAD = 'thread';
export const DISMISS = 'dismiss';

const PERMISSION_NAMES = new Map<bigint, string>([
  [PermissionFlagsBits.ViewChannel, 'View Channel'],
  [PermissionFlagsBits.SendMessages, 'Send Messages'],
  [PermissionFlagsBits.EmbedLinks, 'Embed Links'],
  [PermissionFlagsBits.CreatePublicThreads, 'Create Public Threads'],
  [PermissionFlagsBits.SendMessagesInThreads, 'Send Messages in Threads'],
]);

/** "**Create Public Threads**, **Embed Links**". */
export const permissionNames = (permissions: readonly bigint[]) =>
  permissions.map((p) => `**${PERMISSION_NAMES.get(p) ?? String(p)}**`).join(', ');

/** Reply under a long code block: two buttons for its author (or a mod). */
export function suggestionMessage(
  botConfig: Pick<BotConfig, 'embedColor'>,
  addressAs: string,
  lines: number,
  messageId: string,
  authorId: string,
): MessageReplyOptions {
  const embed = infoEmbed(
    botConfig,
    undefined,
    `💻 ${addressAs}, kodenya cukup panjang (${lines} baris). Supaya channel tetap rapi, bahas kode ini di thread?`,
  );
  const row = new ActionRowBuilder<ButtonBuilder>().addComponents(
    new ButtonBuilder()
      .setCustomId(componentId(MODULE, THREAD, messageId, authorId))
      .setStyle(ButtonStyle.Primary)
      .setEmoji('🧵')
      .setLabel('Buat thread'),
    new ButtonBuilder()
      .setCustomId(componentId(MODULE, DISMISS, authorId))
      .setStyle(ButtonStyle.Secondary)
      .setLabel('Abaikan'),
  );
  return {
    embeds: [embed],
    components: [row],
    allowedMentions: { parse: [], repliedUser: false },
  };
}
