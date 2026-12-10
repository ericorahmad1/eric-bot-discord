import { defineCommand, errorEmbed, successEmbed } from '#core';
import { ModerationRepository } from '../repository.js';
import { WarningService } from '../service.js';
import { warningsEmbed } from '../views.js';
import { userOption } from './shared.js';

export const warningsCommand = defineCommand({
  name: 'warnings',
  description: 'Lihat atau hapus peringatan member',
  access: 'mod',
  subcommands: [
    {
      name: 'lihat',
      description: 'Daftar peringatan aktif seorang member',
      options: [userOption('Member yang dicek')],
      async execute(ctx) {
        const user = ctx.options.getUser('user', true);
        const service = new WarningService(new ModerationRepository(ctx.module.db));
        const { warnings, activeCount } = service.list(ctx.guild.id, user.id);
        await ctx.reply(
          { embeds: [warningsEmbed(ctx.botConfig, user, warnings, activeCount)] },
          { ephemeral: true },
        );
      },
    },
    {
      name: 'hapus',
      description: 'Cabut satu peringatan berdasarkan nomornya',
      options: [
        {
          name: 'nomor',
          description: 'Nomor peringatan, mis. 12 (lihat /warnings lihat)',
          type: 'integer',
          required: true,
          minValue: 1,
        },
      ],
      async execute(ctx) {
        const id = ctx.options.getInteger('nomor', true);
        const service = new WarningService(new ModerationRepository(ctx.module.db));
        const { result, warning } = service.revoke(ctx.guild.id, id, ctx.user.id);
        if (result === 'not-found' || !warning) {
          await ctx.reply(
            { embeds: [errorEmbed(`Peringatan #${id} tidak ditemukan.`)] },
            { ephemeral: true },
          );
          return;
        }
        if (result === 'already-revoked') {
          await ctx.reply(
            { embeds: [errorEmbed(`Peringatan #${id} sudah dicabut sebelumnya.`)] },
            { ephemeral: true },
          );
          return;
        }
        ctx.module.bus.emit('moderation.warningRevoked', {
          guildId: ctx.guild.id,
          warningId: id,
          targetId: warning.userId,
          moderatorId: ctx.user.id,
        });
        await ctx.reply(
          { embeds: [successEmbed(`Peringatan #${id} untuk <@${warning.userId}> sudah dicabut.`)] },
          { ephemeral: true },
        );
      },
    },
  ],
});
