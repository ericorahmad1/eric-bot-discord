import { defineCommand } from '#core';
import { ModerationRepository } from '../repository.js';
import { WarningService } from '../service.js';
import { actionEmbed, noticeEmbed } from '../views.js';
import { notify, reasonOption, resolveTarget, userOption } from './shared.js';

export const warnCommand = defineCommand({
  name: 'warn',
  description: 'Beri peringatan ke member (tercatat)',
  access: 'mod',
  options: [userOption('Member yang diberi peringatan'), reasonOption(true)],
  async execute(ctx) {
    const target = await resolveTarget(ctx, 'warn');
    if (!target) return;
    const reason = ctx.options.getString('alasan', true);
    const service = new WarningService(new ModerationRepository(ctx.module.db));
    const { id, activeCount } = service.warn({
      guildId: ctx.guild.id,
      userId: target.user.id,
      moderatorId: ctx.user.id,
      reason,
    });
    const delivered = await notify(
      target.user,
      noticeEmbed(ctx.guild.name, 'warn', reason, `(peringatan ke-${activeCount})`),
    );
    ctx.module.bus.emit('moderation.action', {
      guildId: ctx.guild.id,
      action: 'warn',
      targetId: target.user.id,
      moderatorId: ctx.user.id,
      reason,
      warningId: id,
    });
    await ctx.reply({
      embeds: [
        actionEmbed({
          action: 'warn',
          target: target.user,
          reason,
          detail: `(#${id}, total ${activeCount} aktif)`,
          dmFailed: !delivered,
        }),
      ],
    });
  },
});
