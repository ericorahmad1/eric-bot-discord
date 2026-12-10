import { defineCommand } from '#core';
import { PermissionFlagsBits } from 'discord.js';
import { actionEmbed, noticeEmbed } from '../views.js';
import {
  auditReason,
  cannot,
  fail,
  notify,
  reasonOption,
  resolveTarget,
  userOption,
} from './shared.js';

export const kickCommand = defineCommand({
  name: 'kick',
  description: 'Keluarkan member dari server (masih bisa masuk lagi lewat undangan)',
  access: 'mod',
  botPermissions: [PermissionFlagsBits.KickMembers],
  options: [userOption('Member yang dikeluarkan'), reasonOption()],
  async execute(ctx) {
    const target = await resolveTarget(ctx, 'kick');
    if (!target?.member) return;
    if (!target.member.kickable) {
      await fail(ctx, cannot(ctx, 'mengeluarkan member itu. Cek posisi role bot.'));
      return;
    }
    const reason = ctx.options.getString('alasan');
    // DM first: after the kick we may no longer share a server with the user.
    const delivered = await notify(target.user, noticeEmbed(ctx.guild.name, 'kick', reason));
    await target.member.kick(auditReason(ctx, reason));
    ctx.module.bus.emit('moderation.action', {
      guildId: ctx.guild.id,
      action: 'kick',
      targetId: target.user.id,
      moderatorId: ctx.user.id,
      reason,
    });
    await ctx.reply({
      embeds: [actionEmbed({ action: 'kick', target: target.user, reason, dmFailed: !delivered })],
    });
  },
});
