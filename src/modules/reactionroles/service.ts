import type { ModuleContext } from '#core';
import { DiscordAPIError, PermissionFlagsBits, RESTJSONErrorCodes, type Guild } from 'discord.js';
import { PanelRepository, type Panel } from './repository.js';
import { panelMessage } from './views.js';

export const POST_PERMISSIONS = [
  PermissionFlagsBits.ViewChannel,
  PermissionFlagsBits.SendMessages,
  PermissionFlagsBits.EmbedLinks,
];

export type PublishResult = 'updated' | 'posted' | 'channel-missing' | 'no-permission';

const isUnknownMessage = (error: unknown) =>
  error instanceof DiscordAPIError && error.code === RESTJSONErrorCodes.UnknownMessage;

/**
 * Shows the panel's current state in Discord: edits its message, or posts a
 * new one when there is none yet or it was deleted.
 */
export async function publishPanel(
  ctx: ModuleContext,
  guild: Guild,
  panel: Panel,
): Promise<PublishResult> {
  const repo = new PanelRepository(ctx.db);
  const channel = guild.channels.cache.get(panel.channelId);
  if (!channel?.isTextBased()) return 'channel-missing';
  const me = guild.members.me;
  if (!me || !channel.permissionsFor(me).has(POST_PERMISSIONS)) return 'no-permission';

  const payload = panelMessage(ctx.botConfig, panel, repo.buttons(panel.id));
  if (panel.messageId) {
    try {
      const message = await channel.messages.fetch(panel.messageId);
      await message.edit({ embeds: payload.embeds, components: payload.components ?? [] });
      return 'updated';
    } catch (error) {
      if (!isUnknownMessage(error)) throw error;
    }
  }
  const message = await channel.send(payload);
  repo.setMessage(panel.id, message.id);
  return 'posted';
}

/** Deletes the panel's message if it still exists. */
export async function deletePanelMessage(guild: Guild, panel: Panel): Promise<void> {
  if (!panel.messageId) return;
  const channel = guild.channels.cache.get(panel.channelId);
  if (!channel?.isTextBased()) return;
  try {
    await channel.messages.delete(panel.messageId);
  } catch (error) {
    if (!isUnknownMessage(error)) throw error;
  }
}
