import {
  describeDuration,
  errorEmbed,
  infoEmbed,
  selfRef,
  successEmbed,
  type BotConfig,
} from '#core';
import type { Reminder } from './repository.js';
import { MAX_ACTIVE, type CreateError } from './service.js';

/** Discord renders these in each reader's own time zone. */
export const timeTag = (at: number, style: 'f' | 'F' | 'R') =>
  `<t:${Math.floor(at / 1000)}:${style}>`;

const quote = (text: string) =>
  text
    .split('\n')
    .map((line) => `> ${line}`)
    .join('\n');

const shorten = (text: string, max: number) =>
  text.length > max ? `${text.slice(0, max - 1)}…` : text;

export const FORMAT_HELP =
  'Contoh waktu: `10m`, `2j`, `1j30m`, `3 hari`, `21:00`, `jam 9`, `besok`, `besok 08:00`, `lusa 19.30`, `25/12`, `25/12 08:00`, `1/1/2027 10:00`.';

const ERROR_TEXT: Record<CreateError, string> = {
  format: `Waktunya belum bisa dibaca. ${FORMAT_HELP}`,
  past: 'Waktu itu sudah lewat.',
  'too-soon': 'Pengingat paling cepat 1 menit dari sekarang.',
  'too-far': 'Pengingat paling jauh 1 tahun dari sekarang.',
  'too-many': `Kamu sudah punya ${MAX_ACTIVE} pengingat aktif. Hapus salah satunya dengan \`/reminders hapus\`.`,
  empty: 'Pesan pengingatnya masih kosong.',
};

export const createErrorEmbed = (error: CreateError) => errorEmbed(ERROR_TEXT[error]);

export function createdEmbed(botConfig: BotConfig, addressAs: string, reminder: Reminder) {
  const self = selfRef(botConfig.persona);
  return successEmbed(
    `Baik, ${addressAs}. ${self} akan mengingatkan ${timeTag(reminder.remindAt, 'F')} (${timeTag(reminder.remindAt, 'R')}):\n${quote(shorten(reminder.content, 300))}`,
    `⏰ Pengingat #${reminder.id}`,
  ).setFooter({ text: 'Lihat atau hapus: /reminders lihat · /reminders hapus' });
}

export function listEmbed(botConfig: BotConfig, addressAs: string, reminders: readonly Reminder[]) {
  if (reminders.length === 0)
    return infoEmbed(
      botConfig,
      '⏰ Pengingatmu',
      `${addressAs} belum punya pengingat aktif. Buat dengan \`/remind\`.`,
    );
  const lines = reminders.map(
    (r) =>
      `**#${r.id}** · ${timeTag(r.remindAt, 'f')} (${timeTag(r.remindAt, 'R')}) · <#${r.channelId}>\n${quote(shorten(r.content.replace(/\n+/g, ' '), 100))}`,
  );
  return infoEmbed(botConfig, '⏰ Pengingatmu', lines.join('\n')).setFooter({
    text: `${reminders.length}/${MAX_ACTIVE} · hapus dengan /reminders hapus nomor:<#>`,
  });
}

/** The message that delivers a reminder; it pings only its owner. */
export function deliveryText(
  botConfig: BotConfig,
  reminder: Reminder,
  lateMs: number,
  viaDm: boolean,
): string {
  const self = selfRef(botConfig.persona);
  const lines = [
    `⏰ <@${reminder.userId}>, ${self} mengingatkan:`,
    quote(reminder.content),
    `-# Dibuat ${timeTag(reminder.createdAt, 'R')} · pengingat #${reminder.id}`,
  ];
  if (lateMs > 0)
    lines.push(
      `-# Terlambat ${describeDuration(Math.round(lateMs / 60_000) * 60_000)} karena ${self} sedang tidak aktif.`,
    );
  if (viaDm) lines.push(`-# Dikirim lewat DM karena channel asalnya tidak bisa ${self} pakai.`);
  return lines.join('\n');
}
