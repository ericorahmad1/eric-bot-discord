import { defineCommand, successEmbed } from '#core';
import { PermissionFlagsBits, type Message } from 'discord.js';
import { fail } from './shared.js';

/** Discord refuses to bulk-delete messages older than 14 days. */
const BULK_DELETE_MAX_AGE_MS = 14 * 24 * 60 * 60 * 1000 - 60_000;

/** Picks which messages to delete: newest first, never the command itself, nothing too old. */
export function selectForPurge(
  messages: readonly Pick<Message, 'id' | 'createdTimestamp' | 'author'>[],
  options: { amount: number; userId: string | null; excludeId: string | null; now: number },
): string[] {
  return messages
    .filter((m) => m.id !== options.excludeId)
    .filter((m) => options.now - m.createdTimestamp < BULK_DELETE_MAX_AGE_MS)
    .filter((m) => options.userId === null || m.author.id === options.userId)
    .slice(0, options.amount)
    .map((m) => m.id);
}

export const purgeCommand = defineCommand({
  name: 'purge',
  description: 'Hapus banyak pesan sekaligus di channel ini (maks. 100, umur < 14 hari)',
  access: 'mod',
  cooldownMs: 5_000,
  botPermissions: [PermissionFlagsBits.ManageMessages, PermissionFlagsBits.ReadMessageHistory],
  options: [
    {
      name: 'jumlah',
      description: 'Berapa pesan (1-100)',
      type: 'integer',
      required: true,
      minValue: 1,
      maxValue: 100,
    },
    { name: 'user', description: 'Hanya pesan dari user ini', type: 'user' },
  ],
  async execute(ctx) {
    const channel = ctx.channel;
    if (!channel || !('bulkDelete' in channel)) {
      await fail(ctx, 'Perintah ini hanya bisa dipakai di channel teks.');
      return;
    }
    await ctx.defer({ ephemeral: true });
    const amount = ctx.options.getInteger('jumlah', true);
    const user = ctx.options.getUser('user');
    const fetched = await channel.messages.fetch({ limit: 100 });
    const ids = selectForPurge([...fetched.values()], {
      amount,
      userId: user?.id ?? null,
      excludeId: ctx.message?.id ?? null,
      now: Date.now(),
    });
    const deleted = ids.length > 0 ? (await channel.bulkDelete(ids, true)).size : 0;
    ctx.module.bus.emit('moderation.purged', {
      guildId: ctx.guild.id,
      channelId: channel.id,
      moderatorId: ctx.user.id,
      count: deleted,
      targetId: user?.id ?? null,
    });
    const note =
      deleted < amount ? ' Pesan yang lebih tua dari 14 hari tidak bisa dihapus massal.' : '';
    await ctx.reply(
      {
        embeds: [
          successEmbed(`${deleted} pesan dihapus${user ? ` dari <@${user.id}>` : ''}.${note}`),
        ],
      },
      { ephemeral: true },
    );
  },
});
