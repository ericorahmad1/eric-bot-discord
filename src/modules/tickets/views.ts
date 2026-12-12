import { componentId, infoEmbed, selfRef, type BotConfig } from '#core';
import {
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  PermissionFlagsBits,
  type EmbedBuilder,
  type MessageCreateOptions,
} from 'discord.js';
import type { Ticket } from './repository.js';

export const MODULE = 'tickets';
export const OPEN = 'open';
export const CLOSE = 'close';
export const REASON_MAX = 200;

type Config = Pick<BotConfig, 'embedColor' | 'persona'>;

const PERMISSION_NAMES = new Map<bigint, string>([
  [PermissionFlagsBits.ViewChannel, 'View Channel'],
  [PermissionFlagsBits.SendMessages, 'Send Messages'],
  [PermissionFlagsBits.EmbedLinks, 'Embed Links'],
  [PermissionFlagsBits.CreatePrivateThreads, 'Create Private Threads'],
  [PermissionFlagsBits.SendMessagesInThreads, 'Send Messages in Threads'],
  [PermissionFlagsBits.ManageThreads, 'Manage Threads'],
]);

/** "**Manage Threads**, **Embed Links**". */
export const permissionNames = (permissions: readonly bigint[]) =>
  permissions.map((p) => `**${PERMISSION_NAMES.get(p) ?? String(p)}**`).join(', ');

/** The message in the ticket channel: an explanation and one "open" button. */
export function panelMessage(botConfig: Config): MessageCreateOptions {
  const me = selfRef(botConfig.persona, true);
  const embed = infoEmbed(
    botConfig,
    '🎫 Tiket bantuan',
    `Butuh bantuan staff? Klik tombol di bawah. ${me} akan membuatkan thread pribadi yang hanya terlihat olehmu dan staff.`,
  ).setFooter({ text: 'Satu tiket terbuka per member. Bisa juga lewat /tiket buka.' });
  const button = new ButtonBuilder()
    .setCustomId(componentId(MODULE, OPEN))
    .setStyle(ButtonStyle.Primary)
    .setEmoji('📩')
    .setLabel('Buka tiket');
  return {
    embeds: [embed],
    components: [new ActionRowBuilder<ButtonBuilder>().addComponents(button)],
    allowedMentions: { parse: [] },
  };
}

export function closeButton(ticket: Pick<Ticket, 'id'>): ActionRowBuilder<ButtonBuilder> {
  return new ActionRowBuilder<ButtonBuilder>().addComponents(
    new ButtonBuilder()
      .setCustomId(componentId(MODULE, CLOSE, ticket.id))
      .setStyle(ButtonStyle.Danger)
      .setEmoji('🔒')
      .setLabel('Tutup tiket'),
  );
}

/**
 * First message in a ticket thread. A designed ping: the opener and the staff
 * role only, which also brings them into the private thread.
 */
export function openingMessage(
  botConfig: Config,
  ticket: Pick<Ticket, 'id' | 'number'>,
  opener: { id: string; addressAs: string },
  staffRoleId: string | null,
  reason: string | null,
): MessageCreateOptions {
  const embed = infoEmbed(
    botConfig,
    `🎫 Tiket #${ticket.number}`,
    `Halo ${opener.addressAs}, tuliskan apa yang bisa dibantu di sini. Staff akan membalas secepatnya.\n\nThread ini hanya terlihat olehmu dan staff. Bila sudah selesai, tutup dengan tombol di bawah atau \`/tiket tutup\`.`,
  );
  if (reason) embed.addFields({ name: 'Alasan', value: reason });
  return {
    content: [`<@${opener.id}>`, staffRoleId ? `<@&${staffRoleId}>` : null]
      .filter(Boolean)
      .join(' '),
    embeds: [embed],
    components: [closeButton(ticket)],
    allowedMentions: { parse: [], users: [opener.id], roles: staffRoleId ? [staffRoleId] : [] },
  };
}

export function closedEmbed(
  botConfig: Config,
  ticket: Pick<Ticket, 'number'>,
  closerId: string,
  reason: string | null,
): EmbedBuilder {
  const embed = infoEmbed(
    botConfig,
    `🔒 Tiket #${ticket.number} ditutup`,
    `Ditutup oleh <@${closerId}>. Thread ini dikunci dan diarsipkan; staff masih bisa membacanya.`,
  );
  if (reason) embed.addFields({ name: 'Alasan', value: reason });
  return embed;
}
