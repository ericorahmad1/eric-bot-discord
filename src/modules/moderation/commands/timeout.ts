import { defineCommand, describeDuration, parseDuration } from '#core';
import { PermissionFlagsBits } from 'discord.js';
import { CLEAR_WORDS, MAX_TIMEOUT_MS } from '../duration.js';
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

export const timeoutCommand = defineCommand({
  name: 'timeout',
  description: 'Bisukan member sementara (maks. 28 hari), atau lepas timeout',
  access: 'mod',
  botPermissions: [PermissionFlagsBits.ModerateMembers],
  options: [
    userOption('Member yang di-timeout'),
    {
      name: 'durasi',
      description: 'Contoh: 10m, 2j, 1d, 1h30m. Tulis "lepas" untuk mencabut timeout',
      type: 'string',
      required: true,
      maxLength: 20,
    },
    reasonOption(),
  ],
  async execute(ctx) {
    const target = await resolveTarget(ctx, 'timeout');
    if (!target?.member) return;
    const text = ctx.options.getString('durasi', true).trim().toLowerCase();
    const reason = ctx.options.getString('alasan');
    const clear = CLEAR_WORDS.includes(text);
    const duration = clear ? 0 : parseDuration(text);
    if (duration === null || (!clear && duration === 0)) {
      await fail(ctx, 'Durasi tidak dikenali. Contoh: `10m`, `2j`, `1d`, `1h30m`, atau `lepas`.');
      return;
    }
    if (duration > MAX_TIMEOUT_MS) {
      await fail(ctx, 'Timeout maksimal 28 hari.');
      return;
    }
    if (!target.member.moderatable) {
      await fail(ctx, cannot(ctx, 'men-timeout member itu (admin tidak bisa di-timeout).'));
      return;
    }

    const action = clear ? 'untimeout' : 'timeout';
    const detail = clear ? undefined : `selama ${describeDuration(duration)}`;
    await target.member.timeout(clear ? null : duration, auditReason(ctx, reason));
    const delivered = await notify(
      target.user,
      noticeEmbed(ctx.guild.name, action, reason, detail),
    );
    ctx.module.bus.emit('moderation.action', {
      guildId: ctx.guild.id,
      action,
      targetId: target.user.id,
      moderatorId: ctx.user.id,
      reason,
      ...(clear ? {} : { durationMs: duration }),
    });
    await ctx.reply({
      embeds: [
        actionEmbed({
          action,
          target: target.user,
          reason,
          ...(detail ? { detail } : {}),
          dmFailed: !delivered,
        }),
      ],
    });
  },
});
