import {
  defineCommand,
  errorEmbed,
  infoEmbed,
  selfRef,
  successEmbed,
  type CommandContext,
} from '#core';
import { ChannelType, type EmbedBuilder } from 'discord.js';
import type { CodeHelperSettings } from '../settings.js';
import { missingPermissions } from '../suggest.js';
import { permissionNames } from '../views.js';

const reply = (ctx: CommandContext, embed: EmbedBuilder) =>
  ctx.reply({ embeds: [embed] }, { ephemeral: true });

const current = (ctx: CommandContext) => ctx.module.settings<CodeHelperSettings>(ctx.guild.id);

const save = (ctx: CommandContext, patch: Partial<CodeHelperSettings>) =>
  ctx.module.saveSettings(ctx.guild.id, { ...current(ctx), ...patch });

const channelList = (ctx: CommandContext, ids: readonly string[]) =>
  ids.length === 0
    ? 'semua text channel'
    : ids
        .map((id) => (ctx.guild.channels.cache.has(id) ? `<#${id}>` : '_(channel dihapus)_'))
        .join(', ');

export const codehelperCommand = defineCommand({
  name: 'codehelper',
  description: 'Atur saran thread untuk blok kode panjang',
  access: 'admin',
  subcommands: [
    {
      name: 'lihat',
      description: 'Pengaturan saran thread saat ini',
      async execute(ctx) {
        const settings = current(ctx);
        await reply(
          ctx,
          infoEmbed(ctx.botConfig, '💻 Saran thread kode')
            .setDescription(
              'Pesan dengan blok kode panjang dibalas tawaran untuk membahasnya di thread. Fitur ini mati bawaan; nyalakan dengan `/setup modul`.',
            )
            .addFields(
              { name: 'Minimal baris', value: String(settings.minLines), inline: true },
              { name: 'Channel', value: channelList(ctx, settings.channelIds), inline: true },
            ),
        );
      },
    },
    {
      name: 'baris',
      description: 'Jumlah baris kode yang memunculkan saran',
      options: [
        {
          name: 'jumlah',
          description: '5 sampai 500 (bawaan 25)',
          type: 'integer',
          required: true,
          minValue: 5,
          maxValue: 500,
        },
      ],
      async execute(ctx) {
        const minLines = ctx.options.getInteger('jumlah', true);
        save(ctx, { minLines });
        await reply(ctx, successEmbed(`Saran muncul untuk blok kode mulai ${minLines} baris.`));
      },
    },
    {
      name: 'channel',
      description: 'Pantau atau berhenti memantau satu channel (tanpa daftar = semua channel)',
      options: [
        { name: 'channel', description: 'Text channel', type: 'channel', required: true },
        { name: 'aktif', description: 'Pantau channel ini?', type: 'boolean', required: true },
      ],
      async execute(ctx) {
        const channel = ctx.options.getChannel('channel', true);
        const on = ctx.options.getBoolean('aktif', true);
        const ids = current(ctx).channelIds;
        if (!on) {
          const rest = ids.filter((id) => id !== channel.id);
          save(ctx, { channelIds: rest });
          await reply(
            ctx,
            successEmbed(
              `<#${channel.id}> tidak dipantau lagi. Sekarang dipantau: ${channelList(ctx, rest)}.`,
            ),
          );
          return;
        }
        if (channel.type !== ChannelType.GuildText) {
          await reply(ctx, errorEmbed('Pilih text channel biasa.'));
          return;
        }
        const missing = missingPermissions(channel);
        if (missing.length > 0) {
          await reply(
            ctx,
            errorEmbed(
              `${selfRef(ctx.botConfig.persona, true)} butuh izin ${permissionNames(missing)} di <#${channel.id}>.`,
            ),
          );
          return;
        }
        if (!ids.includes(channel.id) && ids.length >= 25) {
          await reply(ctx, errorEmbed('Maksimal 25 channel.'));
          return;
        }
        const next = ids.includes(channel.id) ? ids : [...ids, channel.id];
        save(ctx, { channelIds: next });
        await reply(ctx, successEmbed(`Sekarang dipantau: ${channelList(ctx, next)}.`));
      },
    },
  ],
});
