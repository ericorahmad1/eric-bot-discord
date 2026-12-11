import { defineComponent, errorEmbed, selfRef, successEmbed } from '#core';
import { MessageFlags, PermissionFlagsBits, type EmbedBuilder } from 'discord.js';
import { checkPanelRole, isStaffRole } from './checks.js';
import { PanelRepository } from './repository.js';
import { TOGGLE } from './views.js';

/** A member clicked a role button: give the role, or take it back if they have it. */
export const toggleButton = defineComponent({
  id: TOGGLE,
  async handle({ interaction, module, data }) {
    const reply = (embed: EmbedBuilder) =>
      interaction.reply({ embeds: [embed], flags: MessageFlags.Ephemeral }).then(() => undefined);
    const me = selfRef(module.botConfig.persona, true);
    const repo = new PanelRepository(module.db);
    const [panelId = '', roleId = ''] = data;
    const panel = repo.byId(Number(panelId));
    if (!panel || panel.guildId !== interaction.guildId || !repo.button(panel.id, roleId)) {
      await reply(errorEmbed('Tombol ini sudah tidak berlaku. Minta admin memperbarui panelnya.'));
      return;
    }

    const guild = interaction.guild;
    const role = guild.roles.cache.get(roleId);
    const bot = guild.members.me;
    const problem =
      role && bot
        ? checkPanelRole({
            guildId: guild.id,
            roleId: role.id,
            managed: role.managed,
            position: role.position,
            isStaff: isStaffRole(role.permissions),
            botTopRole: bot.roles.highest.position,
            actorTopRole: null,
          })
        : 'missing';
    if (!role || !bot || problem || !bot.permissions.has(PermissionFlagsBits.ManageRoles)) {
      module.logger.warn(
        { guildId: guild.id, roleId, panel: panel.number, problem: problem ?? 'manage-roles' },
        'panel role cannot be given',
      );
      await reply(
        errorEmbed(`${me} tidak bisa memberikan role ini sekarang. Tolong kabari admin server.`),
      );
      return;
    }

    const member = interaction.member;
    const reason = `Panel role #${panel.number}`;
    if (member.roles.cache.has(role.id)) {
      await member.roles.remove(role, reason);
      await reply(successEmbed(`Role <@&${role.id}> dilepas.`));
      return;
    }

    const released: string[] = [];
    if (panel.mode === 'single') {
      for (const other of repo.buttons(panel.id)) {
        if (other.roleId !== role.id && member.roles.cache.has(other.roleId)) {
          released.push(other.roleId);
        }
      }
    }
    if (released.length > 0) await member.roles.remove(released, reason);
    await member.roles.add(role, reason);
    const note =
      released.length > 0 ? `\nDilepas: ${released.map((id) => `<@&${id}>`).join(', ')}` : '';
    await reply(successEmbed(`Kamu sekarang punya role <@&${role.id}>.${note}`));
  },
});
