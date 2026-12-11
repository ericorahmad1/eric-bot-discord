import type { ModuleContext } from '#core';
import type { Guild } from 'discord.js';
import { VoiceTrackerRepository } from './repository.js';
import { VoiceTrackerService, type Presence } from './service.js';

/** Processes whose startup reconcile has run; the minute sync waits for it. */
const reconciled = new WeakSet<ModuleContext>();

export const trackerFor = (ctx: ModuleContext, now?: () => number) =>
  new VoiceTrackerService(new VoiceTrackerRepository(ctx.db), now);

/** The channel that counts: none for the AFK channel. */
export const countedChannel = (guild: Guild, channelId: string | null): string | null =>
  channelId && channelId !== guild.afkChannelId ? channelId : null;

/** Members (not bots) in a counted voice channel right now. */
export function presentIn(guild: Guild): Presence[] {
  const present: Presence[] = [];
  for (const state of guild.voiceStates.cache.values()) {
    const channelId = countedChannel(guild, state.channelId);
    if (!channelId || state.member?.user.bot) continue;
    present.push({ userId: state.id, channelId });
  }
  return present;
}

/**
 * Syncs every guild this process serves with who is in voice. At startup,
 * sessions that were open when the bot went down end at its last heartbeat.
 */
export function syncAll(ctx: ModuleContext, startup: boolean, now: () => number = Date.now): void {
  if (!startup && !reconciled.has(ctx)) return;
  const service = trackerFor(ctx, now);
  const closeAt = startup ? (service.lastBeat() ?? now()) : now();
  const seen = new Set<string>();
  for (const guild of ctx.client.guilds.cache.values()) {
    if (!ctx.handlesGuild(guild.id)) continue;
    seen.add(guild.id);
    if (ctx.isEnabled(guild.id)) service.reconcile(guild.id, presentIn(guild), closeAt);
    else service.stop(guild.id);
  }
  // Guilds the bot has left: their sessions end too.
  for (const guildId of service.repo.openGuilds()) {
    if (!seen.has(guildId) && ctx.handlesGuild(guildId)) service.repo.closeGuild(guildId, closeAt);
  }
  service.beat();
  reconciled.add(ctx);
}
