import { defineCommand, describeDuration, parseDuration, successEmbed } from '#core';
import { PermissionFlagsBits } from 'discord.js';
import { auditReason, botCan, cannot, fail } from './shared.js';

/** Discord's maximum slowmode: 6 hours. */
export const MAX_SLOWMODE_SECONDS = 21_600;
const OFF_WORDS = ['0', 'off', 'mati', 'lepas', 'hapus'];

/** Seconds from "10", "30s", "5m", "1j", or "off"; null when invalid. */
export function parseSlowmode(text: string): number | null {
  const input = text.trim().toLowerCase();
  if (OFF_WORDS.includes(input)) return 0;
  const ms = parseDuration(input, 's');
  if (ms === null || ms === 0) return null;
  return Math.round(ms / 1000);
}

export const slowmodeCommand = defineCommand({
  name: 'slowmode',
  description: 'Atur jeda kirim pesan per member di sebuah channel',
  access: 'mod',
  options: [
    {
      name: 'durasi',
      description: 'Contoh: 10 (detik), 30s, 5m, 1j. Tulis "off" untuk mematikan',
      type: 'string',
      required: true,
      maxLength: 20,
    },
    { name: 'channel', description: 'Channel-nya (kosongkan untuk channel ini)', type: 'channel' },
  ],
  async execute(ctx) {
    const seconds = parseSlowmode(ctx.options.getString('durasi', true));
    if (seconds === null) {
      await fail(ctx, 'Durasi tidak dikenali. Contoh: `10`, `30s`, `5m`, `1j`, atau `off`.');
      return;
    }
    if (seconds > MAX_SLOWMODE_SECONDS) {
      await fail(ctx, 'Slowmode maksimal 6 jam.');
      return;
    }
    const channel = ctx.options.getChannel('channel') ?? ctx.channel;
    if (!channel || !('setRateLimitPerUser' in channel)) {
      await fail(ctx, 'Slowmode hanya bisa di channel teks, forum, voice, atau thread.');
      return;
    }
    const needed = channel.isThread()
      ? PermissionFlagsBits.ManageThreads
      : PermissionFlagsBits.ManageChannels;
    if (!botCan(ctx, channel, needed)) {
      await fail(
        ctx,
        cannot(
          ctx,
          `mengubah <#${channel.id}>. Beri role bot izin ${channel.isThread() ? 'Manage Threads' : 'Manage Channels'} di sana.`,
        ),
      );
      return;
    }
    if (channel.rateLimitPerUser === seconds) {
      await fail(
        ctx,
        seconds === 0
          ? `<#${channel.id}> memang tidak memakai slowmode.`
          : `Slowmode <#${channel.id}> sudah ${describeDuration(seconds * 1000)}.`,
      );
      return;
    }
    await channel.setRateLimitPerUser(seconds, auditReason(ctx, null));
    ctx.module.bus.emit('management.slowmode', {
      guildId: ctx.guild.id,
      channelId: channel.id,
      seconds,
      moderatorId: ctx.user.id,
    });
    await ctx.reply({
      embeds: [
        successEmbed(
          seconds === 0
            ? `🐇 Slowmode <#${channel.id}> dimatikan.`
            : `🐢 Slowmode <#${channel.id}>: member bisa kirim pesan setiap ${describeDuration(seconds * 1000)}.`,
        ),
      ],
    });
  },
});
