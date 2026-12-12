import {
  defineCommand,
  errorEmbed,
  infoEmbed,
  selfRef,
  successEmbed,
  warningEmbed,
  type CommandContext,
} from '#core';
import { ChannelType, PermissionFlagsBits, type EmbedBuilder } from 'discord.js';
import type { TicketsSettings } from '../settings.js';
import {
  archive,
  checkManage,
  isStaff,
  missingPermissions,
  openTicket,
  repoOf,
  serviceOf,
  staffRoleOf,
} from '../threads.js';
import { closedEmbed, panelMessage, permissionNames, REASON_MAX } from '../views.js';

const reply = (ctx: CommandContext, embed: EmbedBuilder) =>
  ctx.reply({ embeds: [embed] }, { ephemeral: true });

const current = (ctx: CommandContext) => ctx.module.settings<TicketsSettings>(ctx.guild.id);

const save = (ctx: CommandContext, patch: Partial<TicketsSettings>) =>
  ctx.module.saveSettings(ctx.guild.id, { ...current(ctx), ...patch });

const staffOf = (ctx: CommandContext) =>
  isStaff(ctx.member, staffRoleOf(ctx.module, ctx.guildConfig), ctx.canUse('mod'));

/** Best effort: the old panel may already be gone. */
async function removePanel(ctx: CommandContext, settings: TicketsSettings) {
  if (!settings.channelId || !settings.panelMessageId) return;
  const channel = ctx.guild.channels.cache.get(settings.channelId);
  if (!channel?.isTextBased()) return;
  await channel.messages.delete(settings.panelMessageId).catch(() => undefined);
}

export const tiketCommand = defineCommand({
  name: 'tiket',
  description: 'Tiket bantuan lewat thread pribadi dengan staff',
  subcommands: [
    {
      name: 'buka',
      description: 'Buka tiket baru untuk menghubungi staff',
      cooldownMs: 10_000,
      options: [
        {
          name: 'alasan',
          description: 'Apa yang perlu dibantu',
          type: 'string',
          maxLength: REASON_MAX,
        },
      ],
      async execute(ctx) {
        await ctx.defer({ ephemeral: true });
        const reason = ctx.options.getString('alasan')?.trim() || null;
        const result = await openTicket(ctx.module, ctx.member, ctx.guildConfig, reason);
        if (!result.ok) {
          await reply(ctx, errorEmbed(result.message));
          return;
        }
        await reply(
          ctx,
          successEmbed(
            result.existed
              ? `Kamu masih punya tiket terbuka: <#${result.threadId}>`
              : `Tiketmu sudah dibuat: <#${result.threadId}>`,
          ),
        );
      },
    },
    {
      name: 'tutup',
      description: 'Tutup tiket ini (di dalam thread tiket)',
      options: [
        {
          name: 'alasan',
          description: 'Catatan penutupan',
          type: 'string',
          maxLength: REASON_MAX,
        },
      ],
      async execute(ctx) {
        const check = checkManage(ctx.module, ctx.channel, ctx.member, staffOf(ctx));
        const thread = ctx.channel;
        if (!check.ok || !thread?.isThread()) {
          await reply(ctx, errorEmbed(check.ok ? 'Tiket ini sudah tidak ada.' : check.message));
          return;
        }
        if (!serviceOf(ctx.module).close(check.ticket, ctx.user.id)) {
          await reply(ctx, errorEmbed('Tiket ini sudah ditutup.'));
          return;
        }
        const reason = ctx.options.getString('alasan')?.trim() || null;
        await ctx.reply({
          embeds: [closedEmbed(ctx.botConfig, check.ticket, ctx.user.id, reason)],
        });
        await archive(ctx.module, thread, check.ticket);
      },
    },
    {
      name: 'tambah',
      description: 'Ajak member lain ke tiket ini',
      options: [
        { name: 'member', description: 'Member yang diajak', type: 'user', required: true },
      ],
      async execute(ctx) {
        const check = checkManage(ctx.module, ctx.channel, ctx.member, staffOf(ctx));
        const thread = ctx.channel;
        if (!check.ok || !thread?.isThread()) {
          await reply(ctx, errorEmbed(check.ok ? 'Tiket ini sudah tidak ada.' : check.message));
          return;
        }
        const target = ctx.options.getMember('member');
        if (!target || target.user.bot) {
          await reply(ctx, errorEmbed('Pilih member server ini (bukan bot).'));
          return;
        }
        if (!thread.parent?.permissionsFor(target).has(PermissionFlagsBits.ViewChannel)) {
          await reply(
            ctx,
            errorEmbed(`<@${target.id}> tidak bisa melihat channel tiket, jadi tidak bisa diajak.`),
          );
          return;
        }
        await thread.members.add(target.id);
        await reply(ctx, successEmbed(`<@${target.id}> sekarang ada di tiket ini.`));
      },
    },
    {
      name: 'lihat',
      description: 'Pengaturan tiket dan daftar tiket terbuka',
      access: 'mod',
      async execute(ctx) {
        const settings = current(ctx);
        const channel = settings.channelId
          ? ctx.guild.channels.cache.get(settings.channelId)
          : null;
        const channelText = !settings.channelId
          ? '_mati_'
          : channel
            ? `<#${channel.id}>`
            : '_channel sudah dihapus; pilih lagi dengan `/tiket channel`_';
        const staffRole = staffRoleOf(ctx.module, ctx.guildConfig);
        const staffText = staffRole
          ? `<@&${staffRole}>${settings.staffRoleId ? '' : ' (role mod dari `/setup`)'}`
          : '_belum ada; hanya yang punya izin Manage Threads yang melihat tiket_';
        const open = repoOf(ctx.module).openInGuild(ctx.guild.id);
        await reply(
          ctx,
          infoEmbed(ctx.botConfig, '🎫 Tiket').addFields(
            { name: 'Channel', value: channelText, inline: true },
            { name: 'Staff', value: staffText, inline: true },
            {
              name: `Tiket terbuka (${open.length})`,
              value:
                open.length === 0
                  ? '_tidak ada_'
                  : open
                      .slice(0, 20)
                      .map((t) => `#${t.number} · <#${t.threadId}> · <@${t.openerId}>`)
                      .join('\n'),
            },
          ),
        );
      },
    },
    {
      name: 'channel',
      description: 'Channel untuk panel tiket (kosongkan untuk mematikan)',
      access: 'admin',
      options: [{ name: 'channel', description: 'Text channel tiket', type: 'channel' }],
      async execute(ctx) {
        const settings = current(ctx);
        const channel = ctx.options.getChannel('channel');
        if (!channel) {
          await removePanel(ctx, settings);
          save(ctx, { channelId: null, panelMessageId: null });
          await reply(
            ctx,
            successEmbed('Tiket dimatikan. Tiket yang masih terbuka tetap bisa ditutup.'),
          );
          return;
        }
        if (channel.type !== ChannelType.GuildText) {
          await reply(ctx, errorEmbed('Pilih text channel biasa (bukan forum atau pengumuman).'));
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
        const panel = await channel.send(panelMessage(ctx.botConfig));
        await removePanel(ctx, settings);
        save(ctx, { channelId: channel.id, panelMessageId: panel.id });
        const everyone = channel.permissionsFor(ctx.guild.roles.everyone);
        const canWrite = everyone.has(PermissionFlagsBits.SendMessagesInThreads);
        await reply(
          ctx,
          canWrite
            ? successEmbed(`Panel tiket dipasang di <#${channel.id}>.`)
            : warningEmbed(
                `Panel tiket dipasang di <#${channel.id}>, tetapi @everyone tidak punya izin **Send Messages in Threads** di sana. Pastikan member yang boleh membuka tiket punya izin itu, agar bisa menulis di tiketnya.`,
              ),
        );
      },
    },
    {
      name: 'staff',
      description: 'Role staff yang menangani tiket (kosongkan = role mod dari /setup)',
      access: 'admin',
      options: [{ name: 'role', description: 'Role staff', type: 'role' }],
      async execute(ctx) {
        const role = ctx.options.getRole('role');
        if (role?.id === ctx.guild.id) {
          await reply(ctx, errorEmbed('@everyone tidak bisa dijadikan role staff.'));
          return;
        }
        save(ctx, { staffRoleId: role?.id ?? null });
        const fallback = ctx.guildConfig.modRoleId;
        await reply(
          ctx,
          successEmbed(
            role
              ? `Role staff tiket: <@&${role.id}>. Role ini di-ping di setiap tiket baru dan bisa menutup tiket.`
              : fallback
                ? `Role staff tiket kembali ke role mod: <@&${fallback}>.`
                : 'Role staff tiket dikosongkan. Atur role mod dengan `/setup role` atau pilih role di sini.',
          ),
        );
      },
    },
  ],
});
