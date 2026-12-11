import { defineCommand, errorEmbed } from '#core';
import { RemindersRepository } from '../repository.js';
import { MAX_CONTENT, RemindersService } from '../service.js';
import { createdEmbed, createErrorEmbed, FORMAT_HELP } from '../views.js';
import { splitWhen } from '../when.js';

export const remindCommand = defineCommand({
  name: 'remind',
  description: 'Minta bot mengingatkanmu nanti',
  aliases: ['ingatkan'],
  options: [
    {
      name: 'waktu',
      description: 'Kapan: 10m, 2j, 21:00, besok 08:00, 25/12 08:00',
      type: 'string',
      required: true,
      maxLength: 40,
    },
    {
      name: 'pesan',
      description: 'Apa yang perlu diingatkan',
      type: 'string',
      required: true,
      maxLength: MAX_CONTENT,
    },
  ],
  async execute(ctx) {
    const channelId = ctx.channel?.id;
    if (!channelId) return;
    const service = new RemindersService(new RemindersRepository(ctx.module.db));
    const timeZone = ctx.guildConfig.timezone;
    let when = ctx.options.getString('waktu', true);
    let content = ctx.options.getString('pesan', true);
    if (ctx.source === 'prefix') {
      // `!remind besok 09:00 minum obat`: the time may span several words.
      const split = splitWhen(`${when} ${content}`, Date.now(), timeZone);
      if (!split) {
        await ctx.reply(
          {
            embeds: [
              errorEmbed(
                `Tulis waktunya dulu, lalu pesannya, misalnya \`!remind besok 08:00 minum obat\`. ${FORMAT_HELP}`,
              ),
            ],
          },
          { ephemeral: true },
        );
        return;
      }
      ({ when, content } = split);
    }
    const result = service.create({
      guildId: ctx.guild.id,
      channelId,
      userId: ctx.user.id,
      when,
      content,
      timeZone,
    });
    await ctx.reply(
      {
        embeds: [
          result.ok
            ? createdEmbed(ctx.botConfig, ctx.addressAs, result.reminder)
            : createErrorEmbed(result.error),
        ],
      },
      { ephemeral: true },
    );
  },
});
