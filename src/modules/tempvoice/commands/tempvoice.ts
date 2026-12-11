import {
  defineCommand,
  errorEmbed,
  infoEmbed,
  selfRef,
  successEmbed,
  type CommandContext,
} from '#core';
import type { EmbedBuilder } from 'discord.js';
import { renderName } from '../service.js';
import { NAME_MAX, type TempVoiceSettings } from '../settings.js';
import { permissionNames } from '../views.js';
import { missingHubPermissions, repoOf } from '../voice.js';

const reply = (ctx: CommandContext, embed: EmbedBuilder) =>
  ctx.reply({ embeds: [embed] }, { ephemeral: true });

const current = (ctx: CommandContext) => ctx.module.settings<TempVoiceSettings>(ctx.guild.id);

const save = (ctx: CommandContext, patch: Partial<TempVoiceSettings>) =>
  ctx.module.saveSettings(ctx.guild.id, { ...current(ctx), ...patch });

const limitText = (limit: number) => (limit === 0 ? 'tanpa batas' : `${limit} orang`);

export const tempvoiceCommand = defineCommand({
  name: 'tempvoice',
  description: 'Atur voice channel sementara (Join to Create)',
  access: 'admin',
  subcommands: [
    {
      name: 'lihat',
      description: 'Pengaturan voice sementara saat ini',
      async execute(ctx) {
        const settings = current(ctx);
        const hub = settings.hubChannelId
          ? ctx.guild.channels.cache.get(settings.hubChannelId)
          : null;
        const hubText = !settings.hubChannelId
          ? '_mati_'
          : hub
            ? `<#${hub.id}>`
            : '_channel sudah dihapus; pilih lagi dengan `/tempvoice hub`_';
        const active = repoOf(ctx.module)
          .all()
          .filter((c) => c.guildId === ctx.guild.id);
        await reply(
          ctx,
          infoEmbed(ctx.botConfig, '🔊 Voice sementara').addFields(
            { name: 'Hub', value: hubText, inline: true },
            {
              name: 'Nama channel',
              value: `\`${settings.nameTemplate}\` → ${renderName(settings.nameTemplate, ctx.member.displayName)}`,
              inline: true,
            },
            { name: 'Batas orang', value: limitText(settings.defaultLimit), inline: true },
            {
              name: `Channel aktif (${active.length})`,
              value:
                active.length === 0
                  ? '_tidak ada_'
                  : active
                      .slice(0, 20)
                      .map((c) => `<#${c.channelId}> · <@${c.ownerId}>`)
                      .join('\n'),
            },
          ),
        );
      },
    },
    {
      name: 'hub',
      description: 'Voice channel yang membuat channel baru (kosongkan untuk mematikan)',
      options: [{ name: 'channel', description: 'Voice channel hub', type: 'channel' }],
      async execute(ctx) {
        const channel = ctx.options.getChannel('channel');
        if (!channel) {
          save(ctx, { hubChannelId: null });
          await reply(
            ctx,
            successEmbed('Voice sementara dimatikan. Channel yang ada tetap dihapus saat kosong.'),
          );
          return;
        }
        if (!channel.isVoiceBased() || channel.isThread()) {
          await reply(ctx, errorEmbed('Hub harus berupa voice channel.'));
          return;
        }
        if (repoOf(ctx.module).get(channel.id)) {
          await reply(ctx, errorEmbed('Voice sementara tidak bisa dijadikan hub.'));
          return;
        }
        const missing = missingHubPermissions(ctx.guild, channel);
        if (missing.length > 0) {
          await reply(
            ctx,
            errorEmbed(
              `${selfRef(ctx.botConfig.persona, true)} butuh izin ${permissionNames(missing)} di <#${channel.id}> dan kategorinya.`,
            ),
          );
          return;
        }
        save(ctx, { hubChannelId: channel.id });
        await reply(
          ctx,
          successEmbed(
            `Hub: <#${channel.id}>. Siapa pun yang masuk ke sana dibuatkan voice channel sendiri${
              channel.parent ? ` di kategori **${channel.parent.name}**` : ''
            }, lalu channel itu dihapus begitu kosong.`,
          ),
        );
      },
    },
    {
      name: 'nama',
      description: 'Nama channel baru; {nama} = nama pemiliknya',
      options: [
        {
          name: 'template',
          description: 'Misalnya: 🔊 {nama}',
          type: 'string',
          required: true,
          maxLength: NAME_MAX,
        },
      ],
      async execute(ctx) {
        const template = ctx.options.getString('template', true).trim();
        if (template.length === 0) {
          await reply(ctx, errorEmbed('Template nama tidak boleh kosong.'));
          return;
        }
        save(ctx, { nameTemplate: template });
        await reply(
          ctx,
          successEmbed(
            `Nama channel baru: \`${template}\`, misalnya **${renderName(template, ctx.member.displayName)}**.`,
          ),
        );
      },
    },
    {
      name: 'limit',
      description: 'Batas orang bawaan untuk channel baru (0 = tanpa batas)',
      options: [
        {
          name: 'jumlah',
          description: '0 sampai 99',
          type: 'integer',
          required: true,
          minValue: 0,
          maxValue: 99,
        },
      ],
      async execute(ctx) {
        const limit = ctx.options.getInteger('jumlah', true);
        save(ctx, { defaultLimit: limit });
        await reply(ctx, successEmbed(`Batas orang untuk channel baru: ${limitText(limit)}.`));
      },
    },
  ],
});
