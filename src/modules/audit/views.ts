import { COLORS, describeDuration } from '#core';
import { EmbedBuilder } from 'discord.js';
import type { AuditData, AuditEntry, AuditType, StoredAuditEntry } from './types.js';

const BLUE = 0x5865f2;

const user = (id: string | null | undefined) => (id ? `<@${id}>` : '_tidak diketahui_');
const channel = (id: string | null | undefined) => (id ? `<#${id}>` : '_channel tidak diketahui_');
const role = (id: string | null | undefined) => (id ? `<@&${id}>` : '_role tidak diketahui_');
const str = (data: AuditData, key: string): string | null => {
  const value = data[key];
  return typeof value === 'string' && value.length > 0 ? value : null;
};
const num = (data: AuditData, key: string): number | null => {
  const value = data[key];
  return typeof value === 'number' ? value : null;
};
const list = (data: AuditData, key: string): string[] => {
  const value = data[key];
  return Array.isArray(value) ? value : [];
};

/** Message text shown safely: quoted, without breaking out of the block, length-limited. */
export function quoteText(text: string, max = 1000): string {
  const clipped = text.length > max ? `${text.slice(0, max)}…` : text;
  return clipped
    .split('\n')
    .map((line) => `> ${line}`)
    .join('\n');
}

function messageText(data: AuditData, key: string): string {
  if (data.contentHidden === true) return '_Isi pesan tidak disimpan._';
  const text = str(data, key);
  if (text) return quoteText(text);
  if (data.partial === true) return '_Isi tidak tersedia (pesan lebih lama dari cache bot)._';
  return '_Tanpa teks._';
}

export function formatDuration(ms: number): string {
  const minutes = Math.round(ms / 60_000);
  if (minutes < 60) return `${minutes} menit`;
  const hours = Math.round(minutes / 60);
  if (hours < 48) return `${hours} jam`;
  return `${Math.round(hours / 24)} hari`;
}

interface Described {
  title: string;
  description: string;
  color: number;
}

const reasonLine = (data: AuditData) => `Alasan: ${str(data, 'reason') ?? '_tidak ada_'}`;

/** Title and text of an entry, in Indonesian. Pure, so every type is unit-tested. */
export function describe(entry: AuditEntry): Described {
  const d = entry.data ?? {};
  const t = user(entry.targetId);
  const by = entry.actorId ? ` oleh ${user(entry.actorId)}` : '';
  const describers: Record<AuditType, () => Described> = {
    'message.deleted': () => {
      const files = list(d, 'attachments');
      return {
        title: '🗑️ Pesan dihapus',
        description: `Pesan dari ${t} di ${channel(entry.channelId)}\n${messageText(d, 'content')}${
          files.length > 0 ? `\nLampiran: ${files.join(', ')}` : ''
        }`,
        color: COLORS.error,
      };
    },
    'message.edited': () => ({
      title: '✏️ Pesan diedit',
      description: `${t} di ${channel(entry.channelId)}${
        str(d, 'url') ? ` · [lihat pesan](${str(d, 'url')})` : ''
      }\n**Sebelum**\n${messageText(d, 'before')}\n**Sesudah**\n${messageText(d, 'after')}`,
      color: COLORS.warning,
    }),
    'message.bulkDeleted': () => ({
      title: '🧹 Pesan dihapus massal',
      description: `${num(d, 'count') ?? 0} pesan di ${channel(entry.channelId)}`,
      color: COLORS.error,
    }),
    'member.joined': () => ({
      title: '📥 Member masuk',
      description: `${t} (${str(d, 'username') ?? '?'})${
        num(d, 'accountCreatedAt') !== null
          ? ` · akun dibuat <t:${Math.floor(num(d, 'accountCreatedAt')! / 1000)}:R>`
          : ''
      }`,
      color: COLORS.success,
    }),
    'member.left': () => ({
      title: '📤 Member keluar',
      description: `${t} (${str(d, 'username') ?? '?'})`,
      color: COLORS.warning,
    }),
    'member.rolesChanged': () => {
      const added = list(d, 'added').map((id) => `<@&${id}>`);
      const removed = list(d, 'removed').map((id) => `<@&${id}>`);
      return {
        title: '🎭 Role member diubah',
        description: [
          t,
          added.length > 0 ? `Ditambah: ${added.join(', ')}` : null,
          removed.length > 0 ? `Dicabut: ${removed.join(', ')}` : null,
        ]
          .filter(Boolean)
          .join('\n'),
        color: BLUE,
      };
    },
    'member.nicknameChanged': () => ({
      title: '🏷️ Nickname diubah',
      description: `${t}: ${str(d, 'from') ?? '_(tidak ada)_'} → ${str(d, 'to') ?? '_(tidak ada)_'}`,
      color: BLUE,
    }),
    'voice.joined': () => ({
      title: '🔊 Masuk voice',
      description: `${t} masuk ${channel(entry.channelId)}`,
      color: COLORS.success,
    }),
    'voice.left': () => ({
      title: '🔇 Keluar voice',
      description: `${t} keluar dari ${channel(entry.channelId)}`,
      color: COLORS.warning,
    }),
    'voice.moved': () => ({
      title: '🔀 Pindah voice',
      description: `${t}: ${channel(str(d, 'from'))} → ${channel(entry.channelId)}`,
      color: BLUE,
    }),
    'role.created': () => ({
      title: '➕ Role dibuat',
      description: `**${str(d, 'name') ?? '?'}**`,
      color: COLORS.success,
    }),
    'role.deleted': () => ({
      title: '➖ Role dihapus',
      description: `**${str(d, 'name') ?? '?'}**`,
      color: COLORS.error,
    }),
    'role.updated': () => ({
      title: '🛠️ Role diubah',
      description: [
        str(d, 'from') !== str(d, 'to')
          ? `Nama: **${str(d, 'from') ?? '?'}** → **${str(d, 'to') ?? '?'}**`
          : `**${str(d, 'to') ?? '?'}**`,
        d.permissionsChanged === true ? 'Izin role berubah.' : null,
      ]
        .filter(Boolean)
        .join('\n'),
      color: BLUE,
    }),
    'channel.created': () => ({
      title: '➕ Channel dibuat',
      description: `${channel(entry.channelId)} (**${str(d, 'name') ?? '?'}**)`,
      color: COLORS.success,
    }),
    'channel.deleted': () => ({
      title: '➖ Channel dihapus',
      description: `**#${str(d, 'name') ?? '?'}**`,
      color: COLORS.error,
    }),
    'channel.updated': () => ({
      title: '🛠️ Channel diubah',
      description: `${channel(entry.channelId)}: **${str(d, 'from') ?? '?'}** → **${str(d, 'to') ?? '?'}**`,
      color: BLUE,
    }),
    'ban.added': () => ({
      title: '⛔ User di-ban',
      description: `${t} (${str(d, 'username') ?? '?'})${by}\n${reasonLine(d)}`,
      color: COLORS.error,
    }),
    'ban.removed': () => ({
      title: '✅ Ban dicabut',
      description: `${t} (${str(d, 'username') ?? '?'})${by}`,
      color: COLORS.success,
    }),
    'moderation.warn': () => ({
      title: `⚠️ Peringatan${num(d, 'warningId') !== null ? ` #${num(d, 'warningId')}` : ''}`,
      description: `${t}${by}\n${reasonLine(d)}`,
      color: COLORS.warning,
    }),
    'moderation.timeout': () => ({
      title: '⏱️ Timeout',
      description: `${t}${by}${
        num(d, 'durationMs') !== null ? ` selama ${formatDuration(num(d, 'durationMs')!)}` : ''
      }\n${reasonLine(d)}`,
      color: COLORS.warning,
    }),
    'moderation.untimeout': () => ({
      title: '🔈 Timeout dicabut',
      description: `${t}${by}\n${reasonLine(d)}`,
      color: COLORS.success,
    }),
    'moderation.kick': () => ({
      title: '👢 Kick',
      description: `${t}${by}\n${reasonLine(d)}`,
      color: COLORS.error,
    }),
    'moderation.ban': () => ({
      title: '⛔ Ban',
      description: `${t}${by}\n${reasonLine(d)}`,
      color: COLORS.error,
    }),
    'moderation.warningRevoked': () => ({
      title: `♻️ Peringatan #${num(d, 'warningId') ?? '?'} dicabut`,
      description: `Untuk ${t}${by}`,
      color: COLORS.success,
    }),
    'moderation.purged': () => ({
      title: '🧹 Purge',
      description: `${num(d, 'count') ?? 0} pesan di ${channel(entry.channelId)}${by}${
        entry.targetId ? ` (hanya dari ${t})` : ''
      }`,
      color: COLORS.error,
    }),
    'management.roleAdded': () => ({
      title: '🎭 Role diberikan',
      description: `${t} mendapat ${role(str(d, 'roleId'))}${by}\n${reasonLine(d)}`,
      color: BLUE,
    }),
    'management.roleRemoved': () => ({
      title: '🎭 Role dicabut',
      description: `${role(str(d, 'roleId'))} dicabut dari ${t}${by}\n${reasonLine(d)}`,
      color: BLUE,
    }),
    'management.channelLocked': () => ({
      title: '🔒 Channel dikunci',
      description: `${channel(entry.channelId)}${by}\n${reasonLine(d)}`,
      color: COLORS.warning,
    }),
    'management.channelUnlocked': () => ({
      title: '🔓 Channel dibuka',
      description: `${channel(entry.channelId)}${by}\n${reasonLine(d)}`,
      color: COLORS.success,
    }),
    'management.slowmode': () => {
      const seconds = num(d, 'seconds') ?? 0;
      return {
        title: '🐢 Slowmode diubah',
        description: `${channel(entry.channelId)}: ${
          seconds > 0 ? describeDuration(seconds * 1000) : 'dimatikan'
        }${by}`,
        color: BLUE,
      };
    },
    'management.announced': () => {
      const pinged = str(d, 'pingRoleId');
      return {
        title: '📢 Pengumuman dikirim',
        description: `Di ${channel(entry.channelId)}${by}${
          pinged ? ` · ping ${pinged === entry.guildId ? '@everyone' : role(pinged)}` : ''
        }${str(d, 'url') ? ` · [lihat pesan](${str(d, 'url')})` : ''}`,
        color: BLUE,
      };
    },
    'command.denied': () => ({
      title: '🚫 Perintah ditolak',
      description: `${t} mencoba \`/${str(d, 'command') ?? '?'}\`${
        str(d, 'required') ? ` (khusus ${str(d, 'required')})` : ''
      }`,
      color: COLORS.warning,
    }),
  };
  return describers[entry.type]();
}

export function auditEmbed(entry: AuditEntry, createdAt: number): EmbedBuilder {
  const { title, description, color } = describe(entry);
  return new EmbedBuilder()
    .setColor(color)
    .setTitle(title)
    .setDescription(description.slice(0, 4000))
    .setTimestamp(createdAt);
}

/** One line per entry for `/audit cari`. */
export function historyLine(entry: StoredAuditEntry): string {
  const { title, description } = describe(entry);
  const firstLine = description.split('\n')[0] ?? '';
  return `<t:${Math.floor(entry.createdAt / 1000)}:f> · **${title}** · ${firstLine}`.slice(0, 300);
}
