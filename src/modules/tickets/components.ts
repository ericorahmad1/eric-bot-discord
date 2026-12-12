import { defineComponent, errorEmbed, successEmbed } from '#core';
import { MessageFlags } from 'discord.js';
import { closedEmbed, CLOSE, OPEN } from './views.js';
import { archive, checkManage, isStaff, openTicket, serviceOf, staffRoleOf } from './threads.js';

/** The panel button: open a ticket, or go back to the open one. */
export const openButton = defineComponent({
  id: OPEN,
  async handle({ interaction, module, guildConfig }) {
    await interaction.deferReply({ flags: MessageFlags.Ephemeral });
    const result = await openTicket(module, interaction.member, guildConfig, null);
    const embed = !result.ok
      ? errorEmbed(result.message)
      : result.existed
        ? successEmbed(`Kamu masih punya tiket terbuka: <#${result.threadId}>`)
        : successEmbed(`Tiketmu sudah dibuat: <#${result.threadId}>`);
    await interaction.editReply({ embeds: [embed] });
  },
});

/** The button under a ticket's first message. */
export const closeButton = defineComponent({
  id: CLOSE,
  async handle({ interaction, module, guildConfig, canUse }) {
    const staff = isStaff(interaction.member, staffRoleOf(module, guildConfig), canUse('mod'));
    const check = checkManage(module, interaction.channel, interaction.member, staff);
    const thread = interaction.channel;
    if (!check.ok || !thread?.isThread()) {
      const message = check.ok ? 'Tiket ini sudah tidak ada.' : check.message;
      await interaction.reply({ embeds: [errorEmbed(message)], flags: MessageFlags.Ephemeral });
      return;
    }
    if (!serviceOf(module).close(check.ticket, interaction.user.id)) {
      await interaction.reply({
        embeds: [errorEmbed('Tiket ini sudah ditutup.')],
        flags: MessageFlags.Ephemeral,
      });
      return;
    }
    await interaction.reply({
      embeds: [closedEmbed(module.botConfig, check.ticket, interaction.user.id, null)],
      allowedMentions: { parse: [] },
    });
    await archive(module, thread, check.ticket);
  },
});

export const components = [openButton, closeButton];
