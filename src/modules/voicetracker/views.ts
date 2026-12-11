import { infoEmbed, type BotConfig } from '#core';
import { RETENTION_DAYS, type VoiceStats } from './service.js';

/** "3 jam 5 menit", "45 menit", "0 menit". */
export function formatDuration(ms: number): string {
  const minutes = Math.floor(Math.max(0, ms) / 60_000);
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  if (hours === 0) return `${rest} menit`;
  return rest === 0 ? `${hours} jam` : `${hours} jam ${rest} menit`;
}

const tag = (at: number, style: 'f' | 'R') => `<t:${Math.floor(at / 1000)}:${style}>`;

export function statsEmbed(botConfig: BotConfig, name: string, stats: VoiceStats) {
  const title = `🎙️ Waktu voice ${name}`;
  const footer = `Data ${RETENTION_DAYS} hari terakhir · AFK channel tidak dihitung`;
  if (stats.total === 0 && stats.recent.length === 0)
    return infoEmbed(botConfig, title, `Belum ada catatan voice untuk ${name}.`).setFooter({
      text: footer,
    });

  const embed = infoEmbed(botConfig, title).addFields(
    { name: 'Hari ini', value: formatDuration(stats.today), inline: true },
    { name: '7 hari', value: formatDuration(stats.week), inline: true },
    { name: '30 hari', value: formatDuration(stats.month), inline: true },
    { name: `${RETENTION_DAYS} hari`, value: formatDuration(stats.total), inline: true },
    { name: 'Sesi (30 hari)', value: String(stats.sessionsThisMonth), inline: true },
  );
  if (stats.topChannel)
    embed.addFields({
      name: 'Paling sering (30 hari)',
      value: `<#${stats.topChannel.channelId}> · ${formatDuration(stats.topChannel.total)}`,
      inline: true,
    });
  if (stats.current)
    embed.setDescription(
      `🟢 Sedang di <#${stats.current.channelId}> sejak ${tag(stats.current.since, 'R')}.`,
    );
  if (stats.recent.length > 0)
    embed.addFields({
      name: 'Sesi terakhir',
      value: stats.recent
        .map(
          (s) =>
            `<#${s.channelId}> · ${tag(s.joinedAt, 'f')} · ${
              s.leftAt === null ? 'masih berlangsung' : formatDuration(s.leftAt - s.joinedAt)
            }`,
        )
        .join('\n'),
    });
  return embed.setFooter({ text: footer });
}
