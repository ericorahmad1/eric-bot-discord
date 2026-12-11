import { ACCESS_LABEL, defineCommand, errorEmbed, infoEmbed, type CommandContext } from '#core';
import { PermissionFlagsBits, type Message } from 'discord.js';
import type { ChannelLine } from '../prompt.js';
import { aiFor, llmErrorText } from '../service.js';
import { answerChunks, readableMentions } from '../views.js';

const fail = (ctx: CommandContext, text: string) =>
  ctx.reply({ embeds: [errorEmbed(text)] }, { ephemeral: true });

const DEFAULT_COUNT = 50;
/** Discord returns at most 100 messages per request. */
const FETCH_LIMIT = 100;

export const summaryCommand = defineCommand({
  name: 'summary',
  description: 'Ringkas obrolan terakhir di channel ini dengan AI',
  aliases: ['ringkas'],
  botPermissions: [PermissionFlagsBits.ReadMessageHistory, PermissionFlagsBits.SendMessages],
  options: [
    {
      name: 'jumlah',
      description: 'Berapa pesan terakhir yang diringkas',
      type: 'integer',
      minValue: 5,
      maxValue: FETCH_LIMIT,
    },
  ],
  async execute(ctx) {
    const ai = aiFor(ctx.module);
    const config = ctx.botConfig.ai;
    if (!ctx.canUse(config.summaryAccess)) {
      await fail(ctx, `/summary khusus untuk **${ACCESS_LABEL[config.summaryAccess]}**.`);
      return;
    }
    const mode = ai.mode(ctx.guildConfig);
    if (mode === 'off') {
      await fail(ctx, 'AI sedang dimatikan di server ini.');
      return;
    }
    const channel = ctx.channel;
    if (!channel || !('messages' in channel)) {
      await fail(ctx, 'Perintah ini hanya bisa dipakai di channel teks.');
      return;
    }
    const max = Math.min(config.summaryMaxMessages, FETCH_LIMIT);
    const count = Math.min(ctx.options.getInteger('jumlah') ?? Math.min(DEFAULT_COUNT, max), max);
    const asker = {
      guildId: ctx.guild.id,
      channelId: channel.id,
      userId: ctx.user.id,
      name: ctx.addressAs,
      guildName: ctx.guild.name,
      channelName: channel.name,
    };
    const denial = ai.admit(asker, mode);
    if (denial) {
      await fail(ctx, denial);
      return;
    }
    await ctx.defer();

    let fetched: Message[];
    try {
      // The prefix command's own message is skipped by fetching before it.
      const before = ctx.message?.id;
      fetched = [
        ...(await channel.messages.fetch({ limit: count, ...(before ? { before } : {}) })).values(),
      ];
    } catch (error) {
      ai.forgive(asker.guildId, asker.userId);
      ctx.logger.warn({ err: error }, 'could not read channel history');
      await fail(
        ctx,
        'Gagal membaca riwayat channel ini. Pastikan bot boleh melihat riwayat pesan.',
      );
      return;
    }
    const lines: ChannelLine[] = fetched
      .filter((message) => !message.author.bot || message.author.id === ctx.client.user.id)
      .map((message) => ({
        author: message.member?.displayName ?? message.author.username,
        at: message.createdTimestamp,
        text: readableMentions(message.content, ctx.guild).trim(),
      }))
      .filter((line) => line.text.length > 0)
      .reverse();
    if (lines.length === 0) {
      ai.forgive(asker.guildId, asker.userId);
      await fail(ctx, 'Belum ada obrolan yang bisa diringkas di channel ini.');
      return;
    }

    try {
      const summary = await ai.summarize(asker, lines);
      const [first = '', ...rest] = answerChunks(summary);
      await ctx.reply({
        embeds: [
          infoEmbed(
            ctx.botConfig,
            `Ringkasan ${lines.length} pesan terakhir di #${channel.name}`,
            first,
          ),
        ],
      });
      for (const chunk of rest) await ctx.reply(chunk);
    } catch (error) {
      ai.forgive(asker.guildId, asker.userId);
      ctx.logger.warn({ err: error }, 'AI summary failed');
      await fail(ctx, llmErrorText(error, ctx));
    }
  },
});
