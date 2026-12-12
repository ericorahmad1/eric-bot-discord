import { defineEvent } from '#core';
import type { TicketsSettings } from './settings.js';
import { repoOf, serviceOf } from './threads.js';

/** A ticket thread deleted by hand ends that ticket, so its opener can open a new one. */
const threadDeleted = defineEvent('threadDelete', (ctx, thread) => {
  const ticket = repoOf(ctx).byThread(thread.id);
  if (ticket?.status === 'open') serviceOf(ctx).close(ticket, null);
});

/** A deleted ticket channel switches tickets off. */
const channelDeleted = defineEvent('channelDelete', (ctx, channel) => {
  if (channel.isDMBased()) return;
  const settings = ctx.settings<TicketsSettings>(channel.guild.id);
  if (settings.channelId !== channel.id) return;
  ctx.saveSettings(channel.guild.id, { ...settings, channelId: null, panelMessageId: null });
  ctx.logger.info({ guildId: channel.guild.id }, 'tickets channel deleted; feature off');
});

export const events = [threadDeleted, channelDeleted];
