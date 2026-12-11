import { defineEvent } from '#core';
import { PanelRepository } from './repository.js';
import { publishPanel } from './service.js';

/** A deleted role disappears from every panel, and those panels are redrawn. */
const roleDeleted = defineEvent('roleDelete', async (ctx, role) => {
  const repo = new PanelRepository(ctx.db);
  const panels = repo.withRole(role.guild.id, role.id);
  if (panels.length === 0) return;
  repo.removeRole(role.guild.id, role.id);
  for (const panel of panels) {
    try {
      await publishPanel(ctx, role.guild, panel);
    } catch (error) {
      ctx.logger.warn({ err: error, panel: panel.number }, 'panel not redrawn after role delete');
    }
  }
});

/** Panels in a deleted channel are gone with it. */
const channelDeleted = defineEvent('channelDelete', (ctx, channel) => {
  if (channel.isDMBased()) return Promise.resolve();
  new PanelRepository(ctx.db).deleteInChannel(channel.guild.id, channel.id);
  return Promise.resolve();
});

export const events = [roleDeleted, channelDeleted];
