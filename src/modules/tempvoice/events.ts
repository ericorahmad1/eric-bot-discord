import { defineEvent } from '#core';
import type { TempVoiceSettings } from './settings.js';
import { onHubJoin, removeIfEmpty, repoOf, sweep } from './voice.js';

/** After a restart: channels emptied while the bot was away are deleted. */
const ready = defineEvent('clientReady', async (ctx) => {
  await sweep(ctx);
});

const voiceChanged = defineEvent('voiceStateUpdate', async (ctx, before, after) => {
  if (before.channelId === after.channelId) return;
  if (before.channel) await removeIfEmpty(ctx, before.channel);
  const member = after.member;
  if (!member || member.user.bot || !after.channel) return;
  const { hubChannelId } = ctx.settings<TempVoiceSettings>(after.guild.id);
  if (after.channelId === hubChannelId) await onHubJoin(ctx, member, after.channel);
});

/** A temp channel deleted by hand is forgotten; a deleted hub switches the feature off. */
const channelDeleted = defineEvent('channelDelete', (ctx, channel) => {
  if (channel.isDMBased()) return;
  repoOf(ctx).remove(channel.id);
  const settings = ctx.settings<TempVoiceSettings>(channel.guild.id);
  if (settings.hubChannelId === channel.id) {
    ctx.saveSettings(channel.guild.id, { ...settings, hubChannelId: null });
    ctx.logger.info({ guildId: channel.guild.id }, 'tempvoice hub deleted; feature off');
  }
});

export const events = [ready, voiceChanged, channelDeleted];
