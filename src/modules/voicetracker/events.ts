import { defineEvent } from '#core';
import { countedChannel, syncAll, trackerFor } from './tracker.js';

/** After a (re)start: close sessions left open while the bot was away, open current ones. */
const ready = defineEvent('clientReady', (ctx) => {
  syncAll(ctx, true);
});

/** Join, leave and move. Mute, deafen and streaming changes are ignored. */
const voiceChanged = defineEvent('voiceStateUpdate', (ctx, before, after) => {
  const member = after.member ?? before.member;
  if (!member || member.user.bot) return;
  const from = countedChannel(after.guild, before.channelId);
  const to = countedChannel(after.guild, after.channelId);
  if (from === to) return;
  const tracker = trackerFor(ctx);
  if (to) tracker.joined(after.guild.id, member.id, to);
  else tracker.left(after.guild.id, member.id);
});

export const events = [ready, voiceChanged];
