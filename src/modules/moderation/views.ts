import { COLORS, infoEmbed, successEmbed, type BotConfig } from '#core';
import { EmbedBuilder, type User } from 'discord.js';
import type { ModerationAction } from './events.js';
import type { Warning } from './repository.js';

const PAST: Record<ModerationAction, string> = {
  warn: 'mendapat peringatan',
  timeout: 'di-timeout',
  untimeout: 'sudah dilepas dari timeout',
  kick: 'dikeluarkan dari server',
  ban: 'di-ban dari server',
};

const who = (user: Pick<User, 'id' | 'username'>) => `<@${user.id}> (${user.username})`;
const reasonLine = (reason: string | null) => `Alasan: ${reason ?? '_tidak ada_'}`;

export interface ActionSummary {
  action: ModerationAction;
  target: Pick<User, 'id' | 'username'>;
  reason: string | null;
  /** e.g. "selama 10 menit", "peringatan #12 (3 aktif)". */
  detail?: string;
  /** The user could not be told by DM. */
  dmFailed?: boolean;
}

/** Reply to the moderator. Embeds never ping, so the mention is safe. */
export function actionEmbed(summary: ActionSummary): EmbedBuilder {
  const lines = [
    `${who(summary.target)} ${PAST[summary.action]}${summary.detail ? ` ${summary.detail}` : ''}.`,
    reasonLine(summary.reason),
  ];
  if (summary.dmFailed) lines.push('_DM ke user tidak terkirim (DM-nya tertutup)._');
  return successEmbed(lines.join('\n'));
}

/** Direct message to the affected user. */
export function noticeEmbed(
  guildName: string,
  action: ModerationAction,
  reason: string | null,
  detail?: string,
): EmbedBuilder {
  return new EmbedBuilder()
    .setColor(action === 'warn' ? COLORS.warning : COLORS.error)
    .setTitle(guildName)
    .setDescription(`Kamu ${PAST[action]}${detail ? ` ${detail}` : ''}.\n${reasonLine(reason)}`);
}

export function warningsEmbed(
  botConfig: BotConfig,
  user: Pick<User, 'id' | 'username'>,
  warnings: readonly Warning[],
  activeCount: number,
): EmbedBuilder {
  const embed = infoEmbed(botConfig, `Peringatan untuk ${user.username}`);
  if (warnings.length === 0) return embed.setDescription('Tidak ada peringatan aktif. 👍');
  const lines = warnings.map(
    (w) =>
      `**#${w.id}** · <t:${Math.floor(w.createdAt / 1000)}:d> · oleh <@${w.moderatorId}>\n${w.reason ?? '_tanpa alasan_'}`,
  );
  return embed.setDescription(lines.join('\n\n').slice(0, 4000)).setFooter({
    text: `${activeCount} peringatan aktif${activeCount > warnings.length ? `, ${warnings.length} terbaru ditampilkan` : ''}`,
  });
}
