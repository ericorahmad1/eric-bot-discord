import { defineCommand, errorEmbed } from '#core';
import { trackerFor } from '../tracker.js';
import { statsEmbed } from '../views.js';

export const voicetimeCommand = defineCommand({
  name: 'voicetime',
  description: 'Lihat berapa lama seseorang di voice channel',
  aliases: ['waktuvoice'],
  options: [
    {
      name: 'member',
      description: 'Member yang ingin dilihat (kosongkan untuk dirimu sendiri)',
      type: 'user',
    },
  ],
  async execute(ctx) {
    const user = ctx.options.getUser('member') ?? ctx.user;
    if (user.bot) {
      await ctx.reply(
        { embeds: [errorEmbed('Waktu voice bot tidak dicatat.')] },
        { ephemeral: true },
      );
      return;
    }
    const name =
      user.id === ctx.user.id
        ? ctx.member.displayName
        : (ctx.options.getMember('member')?.displayName ?? user.username);
    const stats = trackerFor(ctx.module).stats(ctx.guild.id, user.id, ctx.guildConfig.timezone);
    await ctx.reply({ embeds: [statsEmbed(ctx.botConfig, name, stats)] });
  },
});
