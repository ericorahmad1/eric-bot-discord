import {
  ActionRowBuilder,
  MessageFlags,
  PermissionsBitField,
  StringSelectMenuBuilder,
  type GuildMember,
} from 'discord.js';
import type { BotCommand, CommandContext } from '../commands/types.js';
import { componentId, defineCommand, defineComponent, moduleTitle } from '../module/define.js';
import type { ComponentHandler, ModuleDefinition } from '../module/types.js';
import { errorEmbed, infoEmbed, successEmbed, warningEmbed } from '../ui/embeds.js';
import type { RuntimeProvider } from './runtime.js';
import { formatDuration, moduleCommandsEmbed, visibleCommands } from './views.js';

const MODULE = 'core';

function enabledModules(ctx: CommandContext, getRuntime: RuntimeProvider): ModuleDefinition[] {
  const runtime = getRuntime();
  return runtime.registry.modules.filter(
    (module) => runtime.moduleState(ctx.guild.id, module.name) === 'enabled',
  );
}

export function createPing(): BotCommand {
  return defineCommand({
    name: 'ping',
    description: 'Cek apakah bot aktif dan berapa latensinya',
    async execute(ctx) {
      const ws = ctx.client.ws.ping;
      await ctx.reply(
        `🏓 Pong, ${ctx.addressAs}! Latensi gateway: **${ws >= 0 ? `${ws} ms` : 'belum terukur'}**`,
      );
    },
  });
}

export function createHelp(getRuntime: RuntimeProvider): BotCommand {
  return defineCommand({
    name: 'help',
    description: 'Daftar perintah yang bisa kamu pakai',
    aliases: ['bantuan'],
    async execute(ctx) {
      const runtime = getRuntime();
      const embed = infoEmbed(
        ctx.botConfig,
        `Bantuan ${ctx.botConfig.displayName}`,
        `Halo, ${ctx.addressAs}. Ini perintah yang bisa kamu pakai:`,
      );
      for (const module of enabledModules(ctx, getRuntime)) {
        const lines = visibleCommands(module, runtime, ctx.member, ctx.guildConfig);
        if (lines.length === 0) continue;
        const value = lines.map((line) => `\`${line.usage}\` — ${line.description}`).join('\n');
        embed.addFields({ name: moduleTitle(module), value: value.slice(0, 1024) });
      }
      const prefixOn = !ctx.botConfig.prefix.allowToggle || ctx.guildConfig.prefixEnabled;
      embed.setFooter({
        text: prefixOn
          ? `Semua perintah juga bisa dipakai dengan prefix ${ctx.guildConfig.prefix}, misalnya ${ctx.guildConfig.prefix}help`
          : 'Prefix sedang nonaktif di server ini; pakai perintah /.',
      });
      await ctx.reply({ embeds: [embed] }, { ephemeral: true });
    },
  });
}

export function createMenu(getRuntime: RuntimeProvider): {
  command: BotCommand;
  component: ComponentHandler;
} {
  const command = defineCommand({
    name: 'menu',
    description: 'Ringkasan fitur bot, pilih modul untuk melihat perintahnya',
    async execute(ctx) {
      const modules = enabledModules(ctx, getRuntime);
      const embed = infoEmbed(
        ctx.botConfig,
        ctx.botConfig.displayName,
        modules.map((module) => `**${moduleTitle(module)}** — ${module.description}`).join('\n'),
      );
      const select = new StringSelectMenuBuilder()
        .setCustomId(componentId(MODULE, 'menu-module'))
        .setPlaceholder('Pilih fitur…')
        .addOptions(
          modules.slice(0, 25).map((module) => ({
            label: (module.label ?? module.name).slice(0, 100),
            value: module.name,
            description: module.description.slice(0, 100),
            ...(module.emoji ? { emoji: module.emoji } : {}),
          })),
        );
      await ctx.reply(
        {
          embeds: [embed],
          components: [new ActionRowBuilder<StringSelectMenuBuilder>().addComponents(select)],
        },
        { ephemeral: true },
      );
    },
  });
  const component = defineComponent({
    id: 'menu-module',
    async handle({ interaction, guildConfig, module: moduleCtx }) {
      if (!interaction.isStringSelectMenu()) return;
      const runtime = getRuntime();
      const chosen = runtime.registry.get(interaction.values[0] ?? '');
      if (!chosen || runtime.moduleState(interaction.guildId, chosen.name) !== 'enabled') {
        await interaction.reply({
          embeds: [errorEmbed('Fitur ini sedang tidak tersedia.')],
          flags: MessageFlags.Ephemeral,
        });
        return;
      }
      const lines = visibleCommands(chosen, runtime, interaction.member, guildConfig);
      await interaction.reply({
        embeds: [moduleCommandsEmbed(chosen, lines, moduleCtx.botConfig)],
        flags: MessageFlags.Ephemeral,
      });
    },
  });
  return { command, component };
}

function missingPermissions(me: GuildMember | null, required: bigint): string[] {
  if (!me) return [];
  const missing = new PermissionsBitField(required).remove(me.permissions);
  return missing.toArray();
}

export function createStatus(getRuntime: RuntimeProvider): BotCommand {
  return defineCommand({
    name: 'status',
    description: 'Status bot dan modul di server ini',
    async execute(ctx) {
      const runtime = getRuntime();
      const icon = { enabled: '✅', disabled: '⏸️', unavailable: '⚠️' } as const;
      // Configuration details (env variable names) are for admins only.
      const isAdmin = runtime.canUse('admin', ctx.member, ctx.guildConfig);
      const lines = runtime.registry.modules.map((module) => {
        const state = runtime.moduleState(ctx.guild.id, module.name);
        const detail = isAdmin ? runtime.registry.unavailableReason(module.name) : null;
        const reason =
          state === 'unavailable' ? ` — belum tersedia${detail ? ` (${detail})` : ''}` : '';
        return `${icon[state]} **${moduleTitle(module)}**${reason}`;
      });
      const enabled = runtime.registry.modules.filter(
        (module) => runtime.moduleState(ctx.guild.id, module.name) === 'enabled',
      );
      const missing = missingPermissions(
        ctx.guild.members.me,
        runtime.registry.permissions(enabled),
      );

      const embed = infoEmbed(ctx.botConfig, `Status ${ctx.botConfig.displayName}`).addFields(
        {
          name: 'Versi',
          value: `v${runtime.version}${runtime.mode === 'development' ? ' (mode uji)' : ''}`,
          inline: true,
        },
        {
          name: 'Aktif sejak',
          value: formatDuration(Date.now() - runtime.startedAt),
          inline: true,
        },
        { name: 'Latensi', value: `${ctx.client.ws.ping} ms`, inline: true },
        { name: 'Fitur', value: lines.join('\n').slice(0, 1024) || '-' },
      );
      if (missing.length > 0) {
        embed.addFields({
          name: '⚠️ Izin bot yang kurang',
          value: missing.join(', ').slice(0, 1024),
        });
      }
      await ctx.reply({ embeds: [embed] });
    },
  });
}

export function createSetup(
  toggleable: readonly ModuleDefinition[],
  getRuntime: RuntimeProvider,
  allowPrefixToggle: boolean,
): BotCommand {
  const choices = toggleable
    .slice(0, 25)
    .map((module) => ({ name: moduleTitle(module).slice(0, 100), value: module.name }));
  const prefixSub = {
    name: 'prefix',
    description: 'Atur prefix untuk perintah teks',
    options: [
      {
        name: 'karakter',
        description: 'Prefix baru, maks. 3 karakter (mis. !)',
        type: 'string',
        maxLength: 3,
      },
      ...(allowPrefixToggle
        ? [
            {
              name: 'aktif',
              description: 'Aktifkan perintah dengan prefix',
              type: 'boolean',
            } as const,
          ]
        : []),
    ],
    async execute(ctx: CommandContext) {
      const prefix = ctx.options.getString('karakter');
      const enabled = allowPrefixToggle ? ctx.options.getBoolean('aktif') : null;
      if (prefix === null && enabled === null) {
        await ctx.reply({ embeds: [warningEmbed('Isi minimal satu opsi.')] }, { ephemeral: true });
        return;
      }
      if (prefix !== null && /\s/.test(prefix)) {
        await ctx.reply(
          { embeds: [errorEmbed('Prefix tidak boleh berisi spasi.')] },
          { ephemeral: true },
        );
        return;
      }
      const config = ctx.module.guilds.update(ctx.guild.id, {
        ...(prefix !== null ? { prefix } : {}),
        ...(enabled !== null ? { prefixEnabled: enabled } : {}),
      });
      const state = !allowPrefixToggle || config.prefixEnabled ? 'aktif' : 'nonaktif';
      await ctx.reply(
        { embeds: [successEmbed(`Prefix sekarang \`${config.prefix}\` (${state}).`)] },
        { ephemeral: true },
      );
    },
  } as const;

  return defineCommand({
    name: 'setup',
    description: 'Pengaturan bot untuk server ini',
    access: 'admin',
    slashOnly: true,
    subcommands: [
      {
        name: 'lihat',
        description: 'Lihat pengaturan saat ini',
        async execute(ctx) {
          const runtime = getRuntime();
          const c = ctx.guildConfig;
          const role = (id: string | null) => (id ? `<@&${id}>` : '_belum diatur_');
          const modules = runtime.registry.modules
            .filter((module) => !module.alwaysEnabled)
            .map(
              (module) =>
                `${runtime.moduleState(ctx.guild.id, module.name) === 'enabled' ? '✅' : '⏸️'} ${moduleTitle(module)}`,
            );
          const embed = infoEmbed(ctx.botConfig, 'Pengaturan server').addFields(
            { name: 'Role admin', value: role(c.adminRoleId), inline: true },
            { name: 'Role mod', value: role(c.modRoleId), inline: true },
            { name: 'Role DJ', value: role(c.djRoleId), inline: true },
            {
              name: 'Prefix',
              value: `\`${c.prefix}\`${allowPrefixToggle && !c.prefixEnabled ? ' (nonaktif)' : ''}`,
              inline: true,
            },
            { name: 'Zona waktu', value: c.timezone, inline: true },
            { name: 'Fitur', value: modules.join('\n') || '-' },
          );
          await ctx.reply({ embeds: [embed] }, { ephemeral: true });
        },
      },
      {
        name: 'role',
        description: 'Atur role admin, moderator, dan DJ',
        options: [
          { name: 'admin', description: 'Role yang dianggap admin bot', type: 'role' },
          { name: 'mod', description: 'Role yang dianggap moderator', type: 'role' },
          { name: 'dj', description: 'Role DJ untuk musik', type: 'role' },
        ],
        async execute(ctx) {
          const admin = ctx.options.getRole('admin');
          const mod = ctx.options.getRole('mod');
          const dj = ctx.options.getRole('dj');
          if (!admin && !mod && !dj) {
            await ctx.reply(
              { embeds: [warningEmbed('Pilih minimal satu role.')] },
              { ephemeral: true },
            );
            return;
          }
          ctx.module.guilds.update(ctx.guild.id, {
            ...(admin ? { adminRoleId: admin.id } : {}),
            ...(mod ? { modRoleId: mod.id } : {}),
            ...(dj ? { djRoleId: dj.id } : {}),
          });
          const changed = [
            admin && `admin → <@&${admin.id}>`,
            mod && `mod → <@&${mod.id}>`,
            dj && `DJ → <@&${dj.id}>`,
          ].filter(Boolean);
          await ctx.reply(
            { embeds: [successEmbed(`Role diperbarui: ${changed.join(', ')}`)] },
            { ephemeral: true },
          );
        },
      },
      {
        name: 'modul',
        description: 'Nyalakan atau matikan fitur',
        options: [
          { name: 'nama', description: 'Pilih fitur', type: 'string', required: true, choices },
          { name: 'aktif', description: 'Aktif atau tidak', type: 'boolean', required: true },
        ],
        async execute(ctx) {
          const runtime = getRuntime();
          const name = ctx.options.getString('nama', true);
          const enabled = ctx.options.getBoolean('aktif', true);
          const module = toggleable.find((candidate) => candidate.name === name);
          if (!module) {
            await ctx.reply(
              { embeds: [errorEmbed('Fitur itu tidak dikenal. Pilih dari daftar.')] },
              { ephemeral: true },
            );
            return;
          }
          if (!runtime.registry.isAvailable(name)) {
            const reason = runtime.registry.unavailableReason(name) ?? 'tidak tersedia';
            await ctx.reply(
              {
                embeds: [errorEmbed(`**${moduleTitle(module)}** belum bisa dipakai: ${reason}.`)],
              },
              { ephemeral: true },
            );
            return;
          }
          await ctx.defer({ ephemeral: true });
          await runtime.setModuleEnabled(ctx.guild, name, enabled);
          await ctx.reply({
            embeds: [
              successEmbed(
                `**${moduleTitle(module)}** sekarang ${enabled ? 'aktif' : 'nonaktif'}. Daftar perintah sudah diperbarui.`,
              ),
            ],
          });
        },
      },
      prefixSub,
    ],
  });
}
