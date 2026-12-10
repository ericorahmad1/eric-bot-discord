import { defineCommand } from '#core';
import { PermissionFlagsBits } from 'discord.js';
import { actionEmbed, noticeEmbed } from '../views.js';
import { auditReason, cannot, fail, notify, reasonOption, resolveTarget } from './shared.js';

export const banCommand = defineCommand({
  name: 'ban',
  description: 'Ban user dari server (bisa juga user yang sudah keluar)',
  access: 'mod',
  botPermissions: [PermissionFlagsBits.BanMembers],
  options: [
    {
      name: 'user',
      description: 'User yang di-ban (mention atau ID)',
      type: 'user',
      required: true,
    },
    {
      name: 'hapus_pesan',
      description: 'Hapus pesannya dari N hari terakhir (0-7, default 0)',
      type: 'integer',
      minValue: 0,
      maxValue: 7,
    },
    reasonOption(),
  ],
  async execute(ctx) {
    const target = await resolveTarget(ctx, 'ban');
    if (!target) return;
    if (target.member && !target.member.bannable) {
      await fail(ctx, cannot(ctx, 'mem-ban member itu. Cek posisi role bot.'));
      return;
    }
    const reason = ctx.options.getString('alasan');
    const days = ctx.options.getInteger('hapus_pesan') ?? 0;
    // Only members can be reached by DM, and only before they are removed.
    const delivered = target.member
      ? await notify(target.user, noticeEmbed(ctx.guild.name, 'ban', reason))
      : true;
    await ctx.guild.bans.create(target.user.id, {
      reason: auditReason(ctx, reason),
      deleteMessageSeconds: days * 86_400,
    });
    ctx.module.bus.emit('moderation.action', {
      guildId: ctx.guild.id,
      action: 'ban',
      targetId: target.user.id,
      moderatorId: ctx.user.id,
      reason,
    });
    await ctx.reply({
      embeds: [
        actionEmbed({
          action: 'ban',
          target: target.user,
          reason,
          ...(days > 0 ? { detail: `(pesan ${days} hari terakhir dihapus)` } : {}),
          dmFailed: !delivered,
        }),
      ],
    });
  },
});
