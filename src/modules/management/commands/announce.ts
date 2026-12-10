import { defineCommand, successEmbed } from '#core';
import {
  EmbedBuilder,
  PermissionFlagsBits,
  type MessageMentionOptions,
  type Role,
} from 'discord.js';
import { botCan, cannot, fail } from './shared.js';

/** Slash options cannot hold line breaks, so `\n` in the text starts a new line. */
export function announcementText(text: string): string {
  return text.replace(/\\n/g, '\n').trim();
}

interface Ping {
  content: string;
  allowedMentions: MessageMentionOptions;
  /** Needs the bot's Mention Everyone permission. */
  needsMentionEveryone: boolean;
}

export function pingFor(role: Pick<Role, 'id' | 'mentionable'>, guildId: string): Ping {
  if (role.id === guildId) {
    return {
      content: '@everyone',
      allowedMentions: { parse: ['everyone'] },
      needsMentionEveryone: true,
    };
  }
  return {
    content: `<@&${role.id}>`,
    allowedMentions: { roles: [role.id] },
    needsMentionEveryone: !role.mentionable,
  };
}

export const announceCommand = defineCommand({
  name: 'announce',
  description: 'Kirim pengumuman (embed) ke sebuah channel',
  access: 'admin',
  slashOnly: true,
  options: [
    { name: 'channel', description: 'Channel tujuan', type: 'channel', required: true },
    {
      name: 'pesan',
      description: 'Isi pengumuman. Tulis \\n untuk baris baru',
      type: 'string',
      required: true,
      maxLength: 4000,
    },
    { name: 'judul', description: 'Judul (opsional)', type: 'string', maxLength: 256 },
    {
      name: 'ping',
      description: 'Role yang di-ping (opsional; @everyone juga bisa)',
      type: 'role',
    },
  ],
  async execute(ctx) {
    const channel = ctx.options.getChannel('channel', true);
    if (!channel.isTextBased()) {
      await fail(ctx, 'Pengumuman hanya bisa dikirim ke channel teks.');
      return;
    }
    const needed = [
      PermissionFlagsBits.ViewChannel,
      channel.isThread()
        ? PermissionFlagsBits.SendMessagesInThreads
        : PermissionFlagsBits.SendMessages,
      PermissionFlagsBits.EmbedLinks,
    ];
    if (!botCan(ctx, channel, needed)) {
      await fail(
        ctx,
        cannot(
          ctx,
          `mengirim pesan ke <#${channel.id}>. Beri izin View Channel, Send Messages, dan Embed Links.`,
        ),
      );
      return;
    }
    const role = ctx.options.getRole('ping');
    const ping = role ? pingFor(role, ctx.guild.id) : null;
    if (ping?.needsMentionEveryone && !botCan(ctx, channel, PermissionFlagsBits.MentionEveryone)) {
      await fail(
        ctx,
        cannot(
          ctx,
          `mem-ping ${ping.content === '@everyone' ? '@everyone' : 'role itu'}. Aktifkan "Allow anyone to @mention this role" di role tersebut, atau beri role bot izin Mention Everyone.`,
        ),
      );
      return;
    }

    const embed = new EmbedBuilder()
      .setColor(ctx.botConfig.embedColor)
      .setDescription(announcementText(ctx.options.getString('pesan', true)))
      .setFooter({ text: `Diumumkan oleh ${ctx.member.displayName}` })
      .setTimestamp();
    const title = ctx.options.getString('judul');
    if (title) embed.setTitle(title);

    await ctx.defer({ ephemeral: true });
    const message = await channel.send({
      ...(ping ? { content: ping.content } : {}),
      embeds: [embed],
      allowedMentions: ping?.allowedMentions ?? { parse: [] },
    });
    ctx.module.bus.emit('management.announced', {
      guildId: ctx.guild.id,
      channelId: channel.id,
      messageId: message.id,
      url: message.url,
      moderatorId: ctx.user.id,
      pingRoleId: role?.id ?? null,
    });
    await ctx.reply(
      {
        embeds: [
          successEmbed(`📢 Pengumuman terkirim ke <#${channel.id}> · [lihat](${message.url})`),
        ],
      },
      { ephemeral: true },
    );
  },
});
