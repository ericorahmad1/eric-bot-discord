import { defineCommand, errorEmbed, type CommandContext } from '#core';
import { PermissionFlagsBits } from 'discord.js';
import { aiFor, llmErrorText } from '../service.js';
import { answerChunks, readableMentions } from '../views.js';

const fail = (ctx: CommandContext, text: string) =>
  ctx.reply({ embeds: [errorEmbed(text)] }, { ephemeral: true });

export const askCommand = defineCommand({
  name: 'ask',
  description: 'Tanya apa saja ke AI',
  aliases: ['tanya'],
  botPermissions: [PermissionFlagsBits.SendMessages],
  options: [
    {
      name: 'pertanyaan',
      description: 'Pertanyaanmu',
      type: 'string',
      required: true,
      maxLength: 1_500,
    },
  ],
  async execute(ctx) {
    const ai = aiFor(ctx.module);
    const mode = ai.mode(ctx.guildConfig);
    if (mode === 'off') {
      await fail(ctx, 'AI sedang dimatikan di server ini.');
      return;
    }
    const channelId = ctx.channel?.id;
    if (!channelId) return;
    const asker = {
      guildId: ctx.guild.id,
      channelId,
      userId: ctx.user.id,
      name: ctx.addressAs,
      guildName: ctx.guild.name,
      channelName: ctx.channel && 'name' in ctx.channel ? ctx.channel.name : 'channel',
    };
    const denial = ai.admit(asker, mode);
    if (denial) {
      await fail(ctx, denial);
      return;
    }
    await ctx.defer();
    const raw = ctx.options.getString('pertanyaan', true);
    try {
      const answer = await ai.ask({ ...asker, question: readableMentions(raw, ctx.guild) }, mode);
      // A slash command hides its options from others, so repeat the question.
      const header =
        ctx.source === 'slash'
          ? `> **${ctx.addressAs}:** ${raw.slice(0, 200).replace(/\n/g, ' ')}\n\n`
          : '';
      for (const chunk of answerChunks(header + answer)) await ctx.reply(chunk);
    } catch (error) {
      ai.forgive(asker.guildId, asker.userId);
      ctx.logger.warn({ err: error }, 'AI answer failed');
      await fail(ctx, llmErrorText(error, ctx));
    }
  },
});
