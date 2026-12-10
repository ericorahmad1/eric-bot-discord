import {
  defineCommand,
  errorEmbed,
  infoEmbed,
  selfRef,
  successEmbed,
  type CommandContext,
} from '#core';
import { PermissionFlagsBits } from 'discord.js';
import { storesContent } from '../context.js';
import { AuditRepository } from '../repository.js';
import type { AuditSettings } from '../settings.js';
import { historyLine } from '../views.js';

const reply = (ctx: CommandContext, embed: ReturnType<typeof successEmbed>) =>
  ctx.reply({ embeds: [embed] }, { ephemeral: true });

export const auditCommand = defineCommand({
  name: 'audit',
  description: 'Catatan aktivitas server',
  access: 'admin',
  subcommands: [
    {
      name: 'lihat',
      description: 'Pengaturan audit saat ini',
      async execute(ctx) {
        const channelId = ctx.guildConfig.auditChannelId;
        const content = storesContent(ctx.module, ctx.guild.id);
        await reply(
          ctx,
          infoEmbed(ctx.botConfig, '📋 Audit log').addFields(
            {
              name: 'Channel',
              value: channelId ? `<#${channelId}>` : '_belum diatur_',
              inline: true,
            },
            { name: 'Isi pesan', value: content ? 'disimpan' : 'tidak disimpan', inline: true },
            { name: 'Disimpan', value: `${ctx.botConfig.audit.retentionDays} hari`, inline: true },
          ),
        );
      },
    },
    {
      name: 'channel',
      description: 'Pilih channel untuk audit log (kosongkan untuk berhenti mengirim)',
      options: [
        {
          name: 'channel',
          description: 'Channel teks, sebaiknya hanya untuk admin',
          type: 'channel',
        },
      ],
      async execute(ctx) {
        const channel = ctx.options.getChannel('channel');
        if (!channel) {
          ctx.module.guilds.update(ctx.guild.id, { auditChannelId: null });
          await reply(
            ctx,
            successEmbed('Audit log tidak lagi dikirim ke channel (tetap dicatat di database).'),
          );
          return;
        }
        const me = ctx.guild.members.me;
        const granted = me ? channel.permissionsFor(me) : null;
        const needed = [
          PermissionFlagsBits.ViewChannel,
          PermissionFlagsBits.SendMessages,
          PermissionFlagsBits.EmbedLinks,
        ];
        if (!channel.isTextBased() || !granted || !needed.every((flag) => granted.has(flag))) {
          await reply(
            ctx,
            errorEmbed(
              `${selfRef(ctx.botConfig.persona, true)} tidak bisa mengirim pesan ke <#${channel.id}>. Pilih channel teks dan beri izin View Channel, Send Messages, Embed Links.`,
            ),
          );
          return;
        }
        ctx.module.guilds.update(ctx.guild.id, { auditChannelId: channel.id });
        await reply(ctx, successEmbed(`Audit log dikirim ke <#${channel.id}>.`));
      },
    },
    {
      name: 'isi',
      description: 'Simpan atau tidak isi pesan yang dihapus/diedit',
      options: [
        { name: 'aktif', description: 'Simpan isi pesan', type: 'boolean', required: true },
      ],
      async execute(ctx) {
        const store = ctx.options.getBoolean('aktif', true);
        const current = ctx.module.settings<AuditSettings>(ctx.guild.id);
        ctx.module.saveSettings(ctx.guild.id, { ...current, storeMessageContent: store });
        await reply(
          ctx,
          successEmbed(
            store
              ? 'Isi pesan yang dihapus/diedit sekarang disimpan.'
              : 'Isi pesan tidak disimpan lagi; hanya siapa, kapan, dan di channel mana.',
          ),
        );
      },
    },
    {
      name: 'cari',
      description: 'Riwayat aktivitas seorang user',
      access: 'mod',
      options: [
        { name: 'user', description: 'User yang dicari', type: 'user', required: true },
        {
          name: 'jumlah',
          description: 'Berapa catatan (1-25, default 10)',
          type: 'integer',
          minValue: 1,
          maxValue: 25,
        },
      ],
      async execute(ctx) {
        const user = ctx.options.getUser('user', true);
        const limit = ctx.options.getInteger('jumlah') ?? 10;
        const entries = new AuditRepository(ctx.module.db).forUser(ctx.guild.id, user.id, limit);
        const embed = infoEmbed(ctx.botConfig, `📋 Riwayat ${user.username}`).setDescription(
          entries.length > 0
            ? entries.map(historyLine).join('\n').slice(0, 4000)
            : 'Belum ada catatan untuk user ini.',
        );
        await reply(ctx, embed);
      },
    },
  ],
});
