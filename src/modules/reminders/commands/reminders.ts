import { defineCommand, errorEmbed, successEmbed, type Db } from '#core';
import { RemindersRepository } from '../repository.js';
import { RemindersService } from '../service.js';
import { listEmbed } from '../views.js';

const serviceOf = (db: Db) => new RemindersService(new RemindersRepository(db));

export const remindersCommand = defineCommand({
  name: 'reminders',
  description: 'Lihat atau hapus pengingatmu',
  aliases: ['pengingat'],
  subcommands: [
    {
      name: 'lihat',
      description: 'Daftar pengingatmu yang belum terkirim',
      async execute(ctx) {
        const reminders = serviceOf(ctx.module.db).list(ctx.guild.id, ctx.user.id);
        await ctx.reply(
          { embeds: [listEmbed(ctx.botConfig, ctx.addressAs, reminders)] },
          { ephemeral: true },
        );
      },
    },
    {
      name: 'hapus',
      description: 'Batalkan salah satu pengingatmu',
      options: [
        {
          name: 'nomor',
          description: 'Nomor pengingat (lihat /reminders lihat)',
          type: 'integer',
          required: true,
          minValue: 1,
        },
      ],
      async execute(ctx) {
        const id = ctx.options.getInteger('nomor', true);
        const removed = serviceOf(ctx.module.db).cancel(ctx.guild.id, ctx.user.id, id);
        await ctx.reply(
          {
            embeds: [
              removed
                ? successEmbed(`Pengingat #${id} dibatalkan.`)
                : errorEmbed(
                    `Pengingat #${id} tidak ada di daftarmu. Lihat nomornya dengan \`/reminders lihat\`.`,
                  ),
            ],
          },
          { ephemeral: true },
        );
      },
    },
  ],
});
