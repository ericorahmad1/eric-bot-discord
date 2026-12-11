import {
  defineCommand,
  errorEmbed,
  infoEmbed,
  selfRef,
  successEmbed,
  type CommandContext,
  type CommandOption,
} from '#core';
import type { EmbedBuilder } from 'discord.js';
import { checkPanelRole, isStaffRole, panelRoleProblemText } from '../checks.js';
import { MAX_BUTTONS, PanelRepository, type Panel, type PanelMode } from '../repository.js';
import {
  deletePanelMessage,
  POST_PERMISSIONS,
  publishPanel,
  type PublishResult,
} from '../service.js';
import { MODE_LABEL, parseEmoji } from '../views.js';

const panelOption: CommandOption = {
  name: 'panel',
  description: 'Nomor panel (lihat /rolepanel lihat)',
  type: 'integer',
  required: true,
  minValue: 1,
};

const MODE_BY_CHOICE: Readonly<Record<string, PanelMode>> = { bebas: 'multi', satu: 'single' };

const reply = (ctx: CommandContext, embed: EmbedBuilder) =>
  ctx.reply({ embeds: [embed] }, { ephemeral: true });

const fail = (ctx: CommandContext, text: string) => reply(ctx, errorEmbed(text));

const repoOf = (ctx: CommandContext) => new PanelRepository(ctx.module.db);

/** Server owner or bot owner: may add a role above their own. */
const isBoss = (ctx: CommandContext): boolean => ctx.isOwner || ctx.user.id === ctx.guild.ownerId;

/** Finds the panel named by the `panel` option, or explains that it does not exist. */
async function findPanel(ctx: CommandContext): Promise<Panel | null> {
  const number = ctx.options.getInteger('panel', true);
  const panel = repoOf(ctx).byNumber(ctx.guild.id, number);
  if (!panel)
    await fail(ctx, `Panel #${number} tidak ada. Lihat daftarnya dengan \`/rolepanel lihat\`.`);
  return panel;
}

/** What to tell the admin after the panel message was (or could not be) updated. */
function publishNote(ctx: CommandContext, panel: Panel, result: PublishResult): string {
  switch (result) {
    case 'updated':
      return '';
    case 'posted':
      return `\nPesan panel dikirim ke <#${panel.channelId}>.`;
    case 'channel-missing':
      return `\n⚠️ Channel panel sudah tidak ada. Hapus panel ini dengan \`/rolepanel hapus panel:${panel.number}\`.`;
    case 'no-permission':
      return `\n⚠️ ${selfRef(ctx.botConfig.persona, true)} tidak bisa mengirim ke <#${panel.channelId}>; pesan panel belum diperbarui.`;
  }
}

export const rolepanelCommand = defineCommand({
  name: 'rolepanel',
  description: 'Panel tombol untuk mengambil role sendiri',
  access: 'admin',
  subcommands: [
    {
      name: 'buat',
      description: 'Buat panel baru di sebuah channel',
      options: [
        { name: 'channel', description: 'Channel tempat panel', type: 'channel', required: true },
        {
          name: 'judul',
          description: 'Judul panel',
          type: 'string',
          required: true,
          maxLength: 256,
        },
        {
          name: 'keterangan',
          description: 'Teks di bawah judul. Tulis \\n untuk baris baru',
          type: 'string',
          maxLength: 2000,
        },
        {
          name: 'mode',
          description: 'Boleh ambil banyak role, atau hanya satu (bawaan: bebas)',
          type: 'string',
          choices: [
            { name: 'Bebas (boleh banyak role)', value: 'bebas' },
            { name: 'Pilih satu (mis. role warna)', value: 'satu' },
          ],
        },
      ],
      async execute(ctx) {
        const channel = ctx.options.getChannel('channel', true);
        const me = ctx.guild.members.me;
        const granted = me ? channel.permissionsFor(me) : null;
        if (
          !channel.isTextBased() ||
          channel.isThread() ||
          !granted ||
          !POST_PERMISSIONS.every((flag) => granted.has(flag))
        ) {
          await fail(
            ctx,
            `${selfRef(ctx.botConfig.persona, true)} tidak bisa mengirim pesan ke <#${channel.id}>. Pilih channel teks (bukan thread) dan beri izin View Channel, Send Messages, Embed Links.`,
          );
          return;
        }
        const description = ctx.options.getString('keterangan')?.replace(/\\n/g, '\n').trim();
        const repo = repoOf(ctx);
        const panel = repo.create({
          guildId: ctx.guild.id,
          channelId: channel.id,
          title: ctx.options.getString('judul', true).trim(),
          description: description || null,
          mode: MODE_BY_CHOICE[ctx.options.getString('mode') ?? ''] ?? 'multi',
          createdBy: ctx.user.id,
          createdAt: Date.now(),
        });
        const result = await publishPanel(ctx.module, ctx.guild, panel);
        if (result !== 'posted') {
          repo.delete(panel.id);
          await fail(ctx, `Panel tidak bisa dikirim ke <#${channel.id}>.`);
          return;
        }
        await reply(
          ctx,
          successEmbed(
            `Panel **#${panel.number}** (${MODE_LABEL[panel.mode]}) dibuat di <#${channel.id}>.\nTambahkan role dengan \`/rolepanel tambah panel:${panel.number} role:@Role\`.`,
          ),
        );
      },
    },
    {
      name: 'tambah',
      description: 'Tambahkan tombol role ke panel',
      options: [
        panelOption,
        { name: 'role', description: 'Role yang bisa diambil', type: 'role', required: true },
        {
          name: 'label',
          description: 'Tulisan di tombol (bawaan: nama role)',
          type: 'string',
          maxLength: 80,
        },
        { name: 'emoji', description: 'Emoji di tombol, mis. 🎮', type: 'string', maxLength: 64 },
      ],
      async execute(ctx) {
        const panel = await findPanel(ctx);
        if (!panel) return;
        const repo = repoOf(ctx);
        const role = ctx.options.getRole('role', true);
        const buttons = repo.buttons(panel.id);
        if (buttons.some((b) => b.roleId === role.id)) {
          await fail(ctx, `<@&${role.id}> sudah ada di panel #${panel.number}.`);
          return;
        }
        if (buttons.length >= MAX_BUTTONS) {
          await fail(ctx, `Satu panel maksimal ${MAX_BUTTONS} tombol. Buat panel baru.`);
          return;
        }
        const problem = checkPanelRole({
          guildId: ctx.guild.id,
          roleId: role.id,
          managed: role.managed,
          position: role.position,
          isStaff: isStaffRole(role.permissions),
          botTopRole: ctx.guild.members.me?.roles.highest.position ?? 0,
          actorTopRole: isBoss(ctx) ? null : ctx.member.roles.highest.position,
        });
        if (problem) {
          await fail(ctx, panelRoleProblemText(problem, ctx.botConfig.persona));
          return;
        }
        const emoji = parseEmoji(ctx.options.getString('emoji'));
        if (!emoji.ok) {
          await fail(ctx, 'Emoji tidak dikenali. Pakai satu emoji biasa (🎮) atau emoji server.');
          return;
        }
        const label = ctx.options.getString('label')?.trim() || role.name.slice(0, 80);
        repo.addButton(panel.id, { roleId: role.id, label, emoji: emoji.emoji });
        const result = await publishPanel(ctx.module, ctx.guild, panel);
        await reply(
          ctx,
          successEmbed(
            `<@&${role.id}> ditambahkan ke panel #${panel.number}.${publishNote(ctx, panel, result)}`,
          ),
        );
      },
    },
    {
      name: 'hapus-role',
      description: 'Hapus tombol role dari panel',
      options: [
        panelOption,
        { name: 'role', description: 'Role yang dihapus dari panel', type: 'role', required: true },
      ],
      async execute(ctx) {
        const panel = await findPanel(ctx);
        if (!panel) return;
        const role = ctx.options.getRole('role', true);
        if (!repoOf(ctx).removeButton(panel.id, role.id)) {
          await fail(ctx, `<@&${role.id}> tidak ada di panel #${panel.number}.`);
          return;
        }
        const result = await publishPanel(ctx.module, ctx.guild, panel);
        await reply(
          ctx,
          successEmbed(
            `<@&${role.id}> dihapus dari panel #${panel.number}. Member yang sudah punya role itu tetap memilikinya.${publishNote(ctx, panel, result)}`,
          ),
        );
      },
    },
    {
      name: 'hapus',
      description: 'Hapus panel beserta pesannya',
      options: [panelOption],
      async execute(ctx) {
        const panel = await findPanel(ctx);
        if (!panel) return;
        try {
          await deletePanelMessage(ctx.guild, panel);
        } catch (error) {
          ctx.logger.warn({ err: error, panel: panel.number }, 'panel message not deleted');
        }
        repoOf(ctx).delete(panel.id);
        await reply(
          ctx,
          successEmbed(
            `Panel #${panel.number} dihapus. Member yang sudah punya role dari panel itu tetap memilikinya.`,
          ),
        );
      },
    },
    {
      name: 'lihat',
      description: 'Daftar panel role di server ini',
      async execute(ctx) {
        const repo = repoOf(ctx);
        const panels = repo.forGuild(ctx.guild.id);
        const embed = infoEmbed(ctx.botConfig, '🏷️ Panel role');
        if (panels.length === 0) {
          embed.setDescription('Belum ada panel. Buat dengan `/rolepanel buat`.');
        } else {
          for (const panel of panels.slice(0, 25)) {
            const roles = repo.buttons(panel.id).map((b) => `<@&${b.roleId}>`);
            const where = panel.messageId
              ? `https://discord.com/channels/${ctx.guild.id}/${panel.channelId}/${panel.messageId}`
              : `<#${panel.channelId}>`;
            embed.addFields({
              name: `#${panel.number} · ${panel.title}`.slice(0, 256),
              value:
                `${where} · ${MODE_LABEL[panel.mode]}\n${roles.join(' ') || '_belum ada role_'}`.slice(
                  0,
                  1024,
                ),
            });
          }
        }
        await reply(ctx, embed);
      },
    },
  ],
});
