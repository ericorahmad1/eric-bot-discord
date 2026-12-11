import { defineCommand, selfRef, successEmbed } from '#core';
import { aiFor } from '../service.js';

export const forgetCommand = defineCommand({
  name: 'forget',
  description: 'Hapus ingatan AI di channel ini',
  aliases: ['lupakan'],
  access: 'mod',
  async execute(ctx) {
    const channelId = ctx.channel?.id;
    if (!channelId) return;
    const removed = aiFor(ctx.module).repo.forget(ctx.guild.id, channelId);
    const self = selfRef(ctx.botConfig.persona);
    await ctx.reply({
      embeds: [
        successEmbed(
          removed > 0
            ? `${self} sudah melupakan percakapan di channel ini.`
            : `${self} belum mengingat apa pun di channel ini.`,
        ),
      ],
    });
  },
});
