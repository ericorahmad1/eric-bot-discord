import {
  defineCommand,
  errorEmbed,
  infoEmbed,
  selfRef,
  successEmbed,
  type CommandContext,
  type CommandOption,
} from '#core';
import { PermissionFlagsBits, type EmbedBuilder } from 'discord.js';
import { autoRoleProblemText, checkAutoRole, isStaffRole } from '../checks.js';
import { messageFor } from '../service.js';
import { TEXT_MAX, type WelcomeSettings } from '../settings.js';
import { DEFAULT_TEXT, PLACEHOLDER_HELP, textKey, type MessageKind } from '../template.js';

/** Option values are what prefix users type, so they are Indonesian words. */
const KIND_BY_CHOICE: Readonly<Record<string, MessageKind>> = {
  sambutan: 'welcome',
  perpisahan: 'goodbye',
  dm: 'dm',
};

const KIND_LABEL: Readonly<Record<MessageKind, string>> = {
  welcome: 'Sambutan',
  goodbye: 'Perpisahan',
  dm: 'DM ke member baru',
};

const kindOption = (required: boolean): CommandOption => ({
  name: 'jenis',
  description: 'Pesan yang mana',
  type: 'string',
  required,
  choices: [
    { name: 'Sambutan (member masuk)', value: 'sambutan' },
    { name: 'Perpisahan (member keluar)', value: 'perpisahan' },
    { name: 'DM ke member baru', value: 'dm' },
  ],
});

const kindOf = (ctx: CommandContext, fallback: MessageKind): MessageKind =>
  KIND_BY_CHOICE[ctx.options.getString('jenis') ?? ''] ?? fallback;

const reply = (ctx: CommandContext, embed: EmbedBuilder) =>
  ctx.reply({ embeds: [embed] }, { ephemeral: true });

const fail = (ctx: CommandContext, text: string) => reply(ctx, errorEmbed(text));

const current = (ctx: CommandContext) => ctx.module.settings<WelcomeSettings>(ctx.guild.id);

function save(ctx: CommandContext, patch: Partial<WelcomeSettings>): void {
  ctx.module.saveSettings(ctx.guild.id, { ...current(ctx), ...patch });
}

const onOff = (on: boolean) => (on ? 'aktif' : 'mati');

/** Server owner or bot owner: may pick a role above their own. */
const isBoss = (ctx: CommandContext): boolean => ctx.isOwner || ctx.user.id === ctx.guild.ownerId;

export const welcomeCommand = defineCommand({
  name: 'welcome',
  description: 'Pesan sambutan, perpisahan, dan auto-role',
  access: 'admin',
  subcommands: [
    {
      name: 'lihat',
      description: 'Pengaturan welcome saat ini',
      async execute(ctx) {
        const settings = current(ctx);
        const channelId = ctx.guildConfig.welcomeChannelId;
        const custom = (kind: MessageKind) =>
          settings[textKey(kind)] === null ? 'teks bawaan' : 'teks sendiri';
        await reply(
          ctx,
          infoEmbed(ctx.botConfig, '👋 Welcome')
            .addFields(
              {
                name: 'Channel',
                value: channelId ? `<#${channelId}>` : '_belum diatur_',
                inline: true,
              },
              {
                name: 'Auto-role',
                value: settings.autoRoleId ? `<@&${settings.autoRoleId}>` : 'mati',
                inline: true,
              },
              { name: '​', value: '​', inline: true },
              { name: 'Sambutan', value: custom('welcome'), inline: true },
              {
                name: 'Perpisahan',
                value: `${onOff(settings.goodbyeEnabled)}, ${custom('goodbye')}`,
                inline: true,
              },
              { name: 'DM', value: `${onOff(settings.dmEnabled)}, ${custom('dm')}`, inline: true },
              { name: 'Variabel teks', value: PLACEHOLDER_HELP },
            )
            .setFooter({ text: 'Coba hasilnya dengan /welcome tes' }),
        );
      },
    },
    {
      name: 'channel',
      description: 'Channel untuk sambutan & perpisahan (kosongkan untuk berhenti)',
      options: [{ name: 'channel', description: 'Channel teks', type: 'channel' }],
      async execute(ctx) {
        const channel = ctx.options.getChannel('channel');
        if (!channel) {
          ctx.module.guilds.update(ctx.guild.id, { welcomeChannelId: null });
          await reply(ctx, successEmbed('Sambutan dan perpisahan tidak dikirim lagi.'));
          return;
        }
        const me = ctx.guild.members.me;
        const granted = me ? channel.permissionsFor(me) : null;
        const needed = [
          PermissionFlagsBits.ViewChannel,
          PermissionFlagsBits.SendMessages,
          PermissionFlagsBits.EmbedLinks,
        ];
        if (
          !channel.isTextBased() ||
          channel.isThread() ||
          !granted ||
          !needed.every((flag) => granted.has(flag))
        ) {
          await fail(
            ctx,
            `${selfRef(ctx.botConfig.persona, true)} tidak bisa mengirim pesan ke <#${channel.id}>. Pilih channel teks (bukan thread) dan beri izin View Channel, Send Messages, Embed Links.`,
          );
          return;
        }
        ctx.module.guilds.update(ctx.guild.id, { welcomeChannelId: channel.id });
        await reply(ctx, successEmbed(`Sambutan dan perpisahan dikirim ke <#${channel.id}>.`));
      },
    },
    {
      name: 'pesan',
      description: 'Ubah teks pesan (kosongkan teks untuk kembali ke bawaan)',
      options: [
        kindOption(true),
        {
          name: 'teks',
          description: 'Bisa pakai {user} {nama} {server} {jumlah}, \\n = baris baru',
          type: 'string',
          maxLength: TEXT_MAX,
        },
      ],
      async execute(ctx) {
        const kind = kindOf(ctx, 'welcome');
        const text = ctx.options.getString('teks')?.trim() || null;
        save(ctx, { [textKey(kind)]: text });
        await reply(
          ctx,
          successEmbed(
            text
              ? `Teks ${KIND_LABEL[kind].toLowerCase()} disimpan. Cek hasilnya dengan \`/welcome tes\`.`
              : `Teks ${KIND_LABEL[kind].toLowerCase()} kembali ke bawaan:\n> ${DEFAULT_TEXT[kind]}`,
          ),
        );
      },
    },
    {
      name: 'perpisahan',
      description: 'Kirim pesan saat member keluar',
      options: [{ name: 'aktif', description: 'Aktifkan', type: 'boolean', required: true }],
      async execute(ctx) {
        const on = ctx.options.getBoolean('aktif', true);
        save(ctx, { goodbyeEnabled: on });
        await reply(ctx, successEmbed(`Pesan perpisahan ${onOff(on)}.`));
      },
    },
    {
      name: 'dm',
      description: 'Kirim DM ke member baru',
      options: [{ name: 'aktif', description: 'Aktifkan', type: 'boolean', required: true }],
      async execute(ctx) {
        const on = ctx.options.getBoolean('aktif', true);
        save(ctx, { dmEnabled: on });
        await reply(
          ctx,
          successEmbed(
            on
              ? 'DM ke member baru aktif. Member yang menutup DM-nya tidak akan menerimanya.'
              : 'DM ke member baru mati.',
          ),
        );
      },
    },
    {
      name: 'autorole',
      description: 'Role yang otomatis diberikan ke member baru (kosongkan untuk mematikan)',
      options: [{ name: 'role', description: 'Role untuk member baru', type: 'role' }],
      async execute(ctx) {
        const role = ctx.options.getRole('role');
        if (!role) {
          save(ctx, { autoRoleId: null });
          await reply(ctx, successEmbed('Auto-role mati.'));
          return;
        }
        const problem = checkAutoRole({
          guildId: ctx.guild.id,
          roleId: role.id,
          managed: role.managed,
          position: role.position,
          isStaff: isStaffRole(role.permissions),
          botTopRole: ctx.guild.members.me?.roles.highest.position ?? 0,
          actorTopRole: isBoss(ctx) ? null : ctx.member.roles.highest.position,
        });
        if (problem) {
          await fail(ctx, autoRoleProblemText(problem, ctx.botConfig.persona));
          return;
        }
        save(ctx, { autoRoleId: role.id });
        await reply(
          ctx,
          successEmbed(
            `Member baru otomatis mendapat <@&${role.id}>. Akun bot tidak ikut diberi role, dan di server dengan verifikasi aturan, role diberikan setelah member menyetujuinya.`,
          ),
        );
      },
    },
    {
      name: 'tes',
      description: 'Lihat contoh pesan dengan dirimu sebagai member',
      options: [kindOption(false)],
      async execute(ctx) {
        const kind = kindOf(ctx, 'welcome');
        const message = messageFor(ctx.module, kind, ctx.member);
        const notes: string[] = [`Contoh ${KIND_LABEL[kind].toLowerCase()}:`];
        const settings = current(ctx);
        if (kind !== 'dm' && !ctx.guildConfig.welcomeChannelId) {
          notes.push('⚠️ Channel belum diatur, jadi pesan ini belum dikirim ke mana pun.');
        }
        if (kind === 'goodbye' && !settings.goodbyeEnabled)
          notes.push('⚠️ Perpisahan sedang mati.');
        if (kind === 'dm' && !settings.dmEnabled) notes.push('⚠️ DM sedang mati.');
        await ctx.reply(
          {
            content: [...notes, message.content ?? ''].filter(Boolean).join('\n'),
            embeds: message.embeds ?? [],
          },
          { ephemeral: true },
        );
      },
    },
  ],
});
