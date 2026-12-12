import { defineCommand, errorEmbed, infoEmbed, successEmbed, type CommandContext } from '#core';
import type { EmbedBuilder } from 'discord.js';
import {
  checkUrl,
  maskUrl,
  NAME,
  send,
  SIGNATURE_HEADER,
  TIMESTAMP_HEADER,
  TIMEOUT_MS,
  type SendResult,
  type WebhooksEnv,
} from '../service.js';
import { DESCRIPTION_MAX, MAX_TRIGGERS, type WebhooksSettings } from '../settings.js';

const MESSAGE_MAX = 1000;

const reply = (ctx: CommandContext, embed: EmbedBuilder) =>
  ctx.reply({ embeds: [embed] }, { ephemeral: true });

const current = (ctx: CommandContext) => ctx.module.settings<WebhooksSettings>(ctx.guild.id);
const envOf = (ctx: CommandContext) => ctx.module.moduleEnv as unknown as WebhooksEnv;

const nameOption = {
  name: 'nama',
  description: 'Nama trigger, mis. backup-harian',
  type: 'string',
  required: true,
  maxLength: 32,
} as const;

function findTrigger(ctx: CommandContext) {
  const name = ctx.options.getString('nama', true).trim().toLowerCase();
  return { name, trigger: current(ctx).triggers.find((t) => t.name === name) ?? null };
}

function resultEmbed(name: string, result: SendResult): EmbedBuilder {
  if (result.ok) {
    const embed = successEmbed(`Trigger **${name}** terkirim (HTTP ${result.status}).`);
    if (result.reply) embed.addFields({ name: 'Balasan', value: result.reply });
    return embed;
  }
  const why =
    result.reason === 'status'
      ? `tujuan menjawab HTTP ${result.status}`
      : result.reason === 'timeout'
        ? `tidak ada jawaban dalam ${TIMEOUT_MS / 1000} detik`
        : 'tujuan tidak bisa dihubungi';
  return errorEmbed(`Trigger **${name}** gagal: ${why}.`);
}

export const triggerCommand = defineCommand({
  name: 'trigger',
  description: 'Kirim trigger ke n8n atau otomasi lain lewat webhook',
  access: 'admin',
  // Slash only: URLs hold secret paths and must never be typed as a visible `!trigger` message.
  slashOnly: true,
  subcommands: [
    {
      name: 'kirim',
      description: 'Jalankan trigger',
      cooldownMs: 5_000,
      options: [
        nameOption,
        {
          name: 'pesan',
          description: 'Teks yang ikut dikirim',
          type: 'string',
          maxLength: MESSAGE_MAX,
        },
      ],
      async execute(ctx) {
        const { name, trigger } = findTrigger(ctx);
        if (!trigger) {
          await reply(
            ctx,
            errorEmbed(`Trigger **${name}** tidak ada. Lihat daftar: \`/trigger lihat\`.`),
          );
          return;
        }
        await ctx.defer({ ephemeral: true });
        const channel = ctx.channel;
        const result = await send(
          trigger.url,
          {
            event: 'trigger',
            trigger: trigger.name,
            message: ctx.options.getString('pesan')?.trim() || null,
            guild: { id: ctx.guild.id, name: ctx.guild.name },
            channel: channel && 'name' in channel ? { id: channel.id, name: channel.name } : null,
            user: {
              id: ctx.user.id,
              username: ctx.user.username,
              displayName: ctx.member.displayName,
            },
            bot: ctx.botConfig.id,
            sentAt: new Date().toISOString(),
          },
          { secret: envOf(ctx).WEBHOOK_SIGNING_SECRET, userAgent: `${ctx.botConfig.id}-webhooks` },
        );
        ctx.logger.info(
          {
            trigger: trigger.name,
            ok: result.ok,
            status: 'status' in result ? result.status : null,
          },
          'webhook trigger sent',
        );
        await reply(ctx, resultEmbed(trigger.name, result));
      },
    },
    {
      name: 'tambah',
      description: 'Tambah atau ganti trigger',
      options: [
        nameOption,
        { name: 'url', description: 'URL webhook n8n', type: 'string', required: true },
        {
          name: 'keterangan',
          description: 'Untuk apa trigger ini',
          type: 'string',
          maxLength: DESCRIPTION_MAX,
        },
      ],
      async execute(ctx) {
        const { name } = findTrigger(ctx);
        if (!NAME.test(name)) {
          await reply(
            ctx,
            errorEmbed(
              'Nama hanya boleh huruf kecil, angka dan tanda hubung (maks. 32), mis. `backup-harian`.',
            ),
          );
          return;
        }
        const url = checkUrl(
          ctx.options.getString('url', true),
          envOf(ctx).WEBHOOK_ALLOW_HTTP === 'true',
        );
        if (!url.ok) {
          await reply(ctx, errorEmbed(url.reason));
          return;
        }
        const triggers = current(ctx).triggers;
        const exists = triggers.some((t) => t.name === name);
        if (!exists && triggers.length >= MAX_TRIGGERS) {
          await reply(
            ctx,
            errorEmbed(`Maksimal ${MAX_TRIGGERS} trigger. Hapus yang tidak dipakai dulu.`),
          );
          return;
        }
        const entry = {
          name,
          url: url.url,
          description: ctx.options.getString('keterangan')?.trim() || null,
        };
        ctx.module.saveSettings(ctx.guild.id, {
          triggers: exists
            ? triggers.map((t) => (t.name === name ? entry : t))
            : [...triggers, entry],
        });
        await reply(
          ctx,
          successEmbed(
            `Trigger **${name}** ${exists ? 'diperbarui' : 'ditambahkan'} (${maskUrl(url.url)}). Jalankan dengan \`/trigger kirim nama:${name}\`.`,
          ),
        );
      },
    },
    {
      name: 'hapus',
      description: 'Hapus trigger',
      options: [nameOption],
      async execute(ctx) {
        const { name, trigger } = findTrigger(ctx);
        if (!trigger) {
          await reply(ctx, errorEmbed(`Trigger **${name}** tidak ada.`));
          return;
        }
        ctx.module.saveSettings(ctx.guild.id, {
          triggers: current(ctx).triggers.filter((t) => t.name !== name),
        });
        await reply(ctx, successEmbed(`Trigger **${name}** dihapus.`));
      },
    },
    {
      name: 'lihat',
      description: 'Daftar trigger dan cara n8n memeriksa tanda tangannya',
      async execute(ctx) {
        const triggers = current(ctx).triggers;
        const list =
          triggers.length === 0
            ? '_Belum ada. Tambahkan dengan `/trigger tambah`._'
            : triggers
                .map(
                  (t) =>
                    `**${t.name}** · ${maskUrl(t.url)}${t.description ? `\n${t.description}` : ''}`,
                )
                .join('\n');
        await reply(
          ctx,
          infoEmbed(
            ctx.botConfig,
            `🔗 Trigger (${triggers.length}/${MAX_TRIGGERS})`,
            list,
          ).addFields({
            name: 'Tanda tangan',
            value: `Setiap request POST JSON membawa header \`${TIMESTAMP_HEADER}\` (detik) dan \`${SIGNATURE_HEADER}\` = \`sha256=\` + HMAC-SHA256 dari \`<timestamp>.<body>\` dengan \`WEBHOOK_SIGNING_SECRET\`.`,
          }),
        );
      },
    },
  ],
});
