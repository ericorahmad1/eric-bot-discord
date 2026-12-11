import { componentId, type BotConfig } from '#core';
import {
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  EmbedBuilder,
  type MessageCreateOptions,
} from 'discord.js';
import type { Panel, PanelButton } from './repository.js';

export const MODULE = 'reactionroles';
export const TOGGLE = 'toggle';

const CUSTOM_EMOJI = /^<a?:\w{2,32}:\d{17,20}>$/;
/** Only emoji parts (incl. skin tones, ZWJ sequences, flags, keycaps), and at least one real emoji. */
const UNICODE_EMOJI =
  /^(?:\p{Extended_Pictographic}|\p{Regional_Indicator}|\p{Emoji_Modifier}|\u200d|\ufe0f|\u20e3|[#*0-9])+$/u;
const HAS_EMOJI = /\p{Extended_Pictographic}|\p{Regional_Indicator}|\u20e3/u;

export type EmojiInput = { ok: true; emoji: string | null } | { ok: false };

/** A unicode emoji or a custom server emoji (`<:name:id>`); empty = no emoji. */
export function parseEmoji(input: string | null): EmojiInput {
  const value = input?.trim();
  if (!value) return { ok: true, emoji: null };
  if (CUSTOM_EMOJI.test(value)) return { ok: true, emoji: value };
  if (UNICODE_EMOJI.test(value) && HAS_EMOJI.test(value) && [...value].length <= 10) {
    return { ok: true, emoji: value };
  }
  return { ok: false };
}

export const MODE_FOOTER: Readonly<Record<Panel['mode'], string>> = {
  multi: 'Klik tombol untuk mengambil role, klik lagi untuk melepasnya.',
  single: 'Pilih satu role. Memilih role lain akan melepas yang sebelumnya.',
};

export const MODE_LABEL: Readonly<Record<Panel['mode'], string>> = {
  multi: 'bebas',
  single: 'pilih satu',
};

/** The panel message: an embed listing the roles, and one button per role. */
export function panelMessage(
  botConfig: Pick<BotConfig, 'embedColor'>,
  panel: Panel,
  buttons: readonly PanelButton[],
): MessageCreateOptions & { embeds: EmbedBuilder[] } {
  const list = buttons.map((b) => `${b.emoji ? `${b.emoji} ` : ''}<@&${b.roleId}>`).join('\n');
  const description = [panel.description, list || '_Belum ada role._'].filter(Boolean).join('\n\n');
  const embed = new EmbedBuilder()
    .setColor(botConfig.embedColor)
    .setTitle(panel.title)
    .setDescription(description.slice(0, 4096))
    .setFooter({ text: MODE_FOOTER[panel.mode] });

  const rows: ActionRowBuilder<ButtonBuilder>[] = [];
  buttons.forEach((b, index) => {
    if (index % 5 === 0) rows.push(new ActionRowBuilder<ButtonBuilder>());
    const button = new ButtonBuilder()
      .setCustomId(componentId(MODULE, TOGGLE, panel.id, b.roleId))
      .setStyle(ButtonStyle.Secondary)
      .setLabel(b.label);
    if (b.emoji) button.setEmoji(b.emoji);
    rows.at(-1)!.addComponents(button);
  });
  return { embeds: [embed], components: rows, allowedMentions: { parse: [] } };
}
