import { defineCommand, errorEmbed, selfRef, successEmbed, type CommandContext } from '#core';
import type { EmbedBuilder, VoiceBasedChannel } from 'discord.js';
import type { TempChannel } from '../repository.js';
import { canClaim, canManage } from '../service.js';
import { NAME_MAX } from '../settings.js';
import { repoOf } from '../voice.js';

const reply = (ctx: CommandContext, embed: EmbedBuilder) =>
  ctx.reply({ embeds: [embed] }, { ephemeral: true });

/** Discord allows 2 renames per 10 minutes per channel; a third waits in a queue. */
const RENAME_WAIT_MS = 5_000;

interface Target {
  channel: VoiceBasedChannel;
  temp: TempChannel;
}

/** The temp channel the caller is in, or an explanation. */
async function callerChannel(ctx: CommandContext): Promise<Target | null> {
  const channel = ctx.member.voice.channel;
  const temp = channel ? repoOf(ctx.module).get(channel.id) : null;
  if (!channel || !temp) {
    await reply(ctx, errorEmbed('Masuk dulu ke voice sementaramu, lalu jalankan perintah ini.'));
    return null;
  }
  return { channel, temp };
}

/** The caller's channel if they own it (or are mod and up). */
async function managed(ctx: CommandContext): Promise<Target | null> {
  const target = await callerChannel(ctx);
  if (!target) return null;
  if (!canManage(target.temp, ctx.user.id, ctx.canUse('mod'))) {
    await reply(
      ctx,
      errorEmbed(
        `Hanya pemilik channel ini (<@${target.temp.ownerId}>) yang bisa mengubahnya. Kalau pemiliknya sudah keluar, ambil alih dengan \`/vc ambil\`.`,
      ),
    );
    return null;
  }
  return target;
}

async function failed(ctx: CommandContext, error: unknown) {
  ctx.logger.warn({ err: error }, 'tempvoice: change failed');
  await reply(
    ctx,
    errorEmbed(
      `${selfRef(ctx.botConfig.persona, true)} tidak bisa mengubah channel ini. Pastikan ${selfRef(ctx.botConfig.persona)} punya izin **Manage Channels** dan **Manage Permissions** di sana.`,
    ),
  );
}

export const vcCommand = defineCommand({
  name: 'vc',
  description: 'Atur voice sementaramu',
  subcommands: [
    {
      name: 'nama',
      description: 'Ganti nama voice sementaramu',
      options: [
        {
          name: 'nama',
          description: 'Nama baru',
          type: 'string',
          required: true,
          maxLength: NAME_MAX,
        },
      ],
      async execute(ctx) {
        const target = await managed(ctx);
        if (!target) return;
        const name = ctx.options.getString('nama', true).trim().slice(0, NAME_MAX);
        if (name.length === 0) {
          await reply(ctx, errorEmbed('Nama tidak boleh kosong.'));
          return;
        }
        await ctx.defer({ ephemeral: true });
        const rename = target.channel.setName(name).then(() => 'done' as const);
        try {
          const result = await Promise.race([
            rename,
            new Promise<'queued'>((resolve) => setTimeout(() => resolve('queued'), RENAME_WAIT_MS)),
          ]);
          await reply(
            ctx,
            successEmbed(
              result === 'done'
                ? `Nama channel sekarang **${name}**.`
                : `Discord membatasi ganti nama 2 kali per 10 menit. Nama **${name}** dipakai begitu batasnya lewat.`,
            ),
          );
        } catch (error) {
          await failed(ctx, error);
        }
        rename.catch(() => undefined);
      },
    },
    {
      name: 'limit',
      description: 'Batas orang di voice sementaramu (0 = tanpa batas)',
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
        const target = await managed(ctx);
        if (!target) return;
        const limit = ctx.options.getInteger('jumlah', true);
        try {
          await target.channel.setUserLimit(limit);
          await reply(
            ctx,
            successEmbed(limit === 0 ? 'Batas orang dihapus.' : `Batas orang: ${limit}.`),
          );
        } catch (error) {
          await failed(ctx, error);
        }
      },
    },
    {
      name: 'kunci',
      description: 'Kunci voice sementaramu; yang sudah di dalam tetap boleh kembali',
      async execute(ctx) {
        const target = await managed(ctx);
        if (!target) return;
        const { channel, temp } = target;
        try {
          // Whoever is inside now (and the owner) may rejoin later.
          const allowed = new Set([temp.ownerId, ...channel.members.keys()]);
          for (const id of allowed)
            await channel.permissionOverwrites.edit(id, { ViewChannel: true, Connect: true });
          await channel.permissionOverwrites.edit(ctx.guild.roles.everyone, { Connect: false });
          await reply(
            ctx,
            successEmbed(
              '🔒 Channel dikunci. Hanya yang ada di dalam sekarang yang bisa masuk lagi.',
            ),
          );
        } catch (error) {
          await failed(ctx, error);
        }
      },
    },
    {
      name: 'buka',
      description: 'Buka lagi voice sementaramu untuk semua orang',
      async execute(ctx) {
        const target = await managed(ctx);
        if (!target) return;
        try {
          await target.channel.permissionOverwrites.edit(ctx.guild.roles.everyone, {
            Connect: null,
          });
          await reply(ctx, successEmbed('🔓 Channel dibuka lagi.'));
        } catch (error) {
          await failed(ctx, error);
        }
      },
    },
    {
      name: 'ambil',
      description: 'Ambil alih voice sementara yang pemiliknya sudah keluar',
      async execute(ctx) {
        const target = await callerChannel(ctx);
        if (!target) return;
        const { channel, temp } = target;
        if (temp.ownerId === ctx.user.id) {
          await reply(ctx, errorEmbed('Channel ini sudah milikmu.'));
          return;
        }
        if (!canClaim(temp, ctx.user.id, channel.members.has(temp.ownerId))) {
          await reply(ctx, errorEmbed(`Pemiliknya (<@${temp.ownerId}>) masih ada di channel ini.`));
          return;
        }
        repoOf(ctx.module).setOwner(channel.id, ctx.user.id);
        await channel.permissionOverwrites
          .edit(ctx.user.id, { ViewChannel: true, Connect: true })
          .catch(() => undefined);
        await reply(ctx, successEmbed(`Channel ini sekarang milik ${ctx.addressAs}.`));
      },
    },
  ],
});
