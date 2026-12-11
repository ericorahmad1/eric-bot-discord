import { defineCommand, errorEmbed, selfRef, successEmbed, type CommandContext } from '#core';
import { ChannelType, PermissionFlagsBits, type EmbedBuilder } from 'discord.js';
import { MusicRepository } from '../repository.js';
import { musicFor } from '../service.js';
import { voiceFor } from '../voice.js';

const reply = (ctx: CommandContext, embed: EmbedBuilder, ephemeral = false) =>
  ctx.reply({ embeds: [embed] }, { ephemeral });

const fail = (ctx: CommandContext, text: string) => reply(ctx, errorEmbed(text), true);

export const joinCommand = defineCommand({
  name: 'join',
  description: 'Bot masuk ke voice channel dan tetap di sana 24 jam',
  access: 'mod',
  options: [
    {
      name: 'channel',
      description: 'Voice channel (bawaan: channel tempat kamu berada)',
      type: 'channel',
    },
  ],
  async execute(ctx) {
    const me = selfRef(ctx.botConfig.persona, true);
    const channel = ctx.options.getChannel('channel') ?? ctx.member.voice.channel;
    if (!channel) {
      await fail(ctx, 'Masuk ke voice channel dulu, atau pilih channel-nya di `channel`.');
      return;
    }
    if (channel.type !== ChannelType.GuildVoice) {
      await fail(ctx, `<#${channel.id}> bukan voice channel biasa (stage channel tidak didukung).`);
      return;
    }
    const bot = ctx.guild.members.me;
    const granted = bot ? channel.permissionsFor(bot) : null;
    if (!granted?.has([PermissionFlagsBits.ViewChannel, PermissionFlagsBits.Connect])) {
      await fail(ctx, `${me} tidak punya izin View Channel dan Connect di <#${channel.id}>.`);
      return;
    }
    if (!channel.joinable) {
      await fail(
        ctx,
        `<#${channel.id}> sedang penuh, jadi ${selfRef(ctx.botConfig.persona)} tidak bisa masuk.`,
      );
      return;
    }

    const botChannel = ctx.guild.members.me?.voice.channelId;
    if (musicFor(ctx.module).get(ctx.guild.id)?.isPlaying && botChannel !== channel.id) {
      // Music keeps playing where it is; the bot goes to its new home afterwards.
      new MusicRepository(ctx.module.db).stay(
        ctx.guild.id,
        channel.id,
        ctx.channel?.id ?? null,
        Date.now(),
      );
      await reply(
        ctx,
        successEmbed(
          `🔊 <#${channel.id}> jadi channel 24 jam. ${me} pindah ke sana setelah musik selesai.`,
        ),
      );
      return;
    }

    await ctx.defer();
    try {
      await voiceFor(ctx.module).connect(ctx.guild, channel.id);
    } catch (error) {
      ctx.logger.warn({ err: error, channelId: channel.id }, 'join failed');
      await fail(ctx, `${me} gagal tersambung ke <#${channel.id}>. Coba lagi sebentar lagi.`);
      return;
    }
    new MusicRepository(ctx.module.db).stay(
      ctx.guild.id,
      channel.id,
      ctx.channel?.id ?? null,
      Date.now(),
    );
    await reply(
      ctx,
      successEmbed(
        `🔊 ${me} sekarang di <#${channel.id}> dan akan tetap di sana 24 jam, juga setelah restart. Pakai \`/leave\` untuk mengeluarkan ${selfRef(ctx.botConfig.persona)}.`,
      ),
    );
  },
});

export const leaveCommand = defineCommand({
  name: 'leave',
  description: 'Bot keluar dari voice channel dan berhenti 24/7',
  access: 'mod',
  async execute(ctx) {
    const was247 = new MusicRepository(ctx.module.db).stop(ctx.guild.id, Date.now());
    const left = voiceFor(ctx.module).disconnect(ctx.guild.id);
    if (!left && !was247) {
      await fail(ctx, `${selfRef(ctx.botConfig.persona, true)} sedang tidak di voice channel.`);
      return;
    }
    await reply(
      ctx,
      successEmbed(
        `👋 ${selfRef(ctx.botConfig.persona, true)} keluar dari voice channel. Mode 24/7 mati.`,
      ),
    );
  },
});
