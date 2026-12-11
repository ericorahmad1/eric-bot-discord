import { defineEvent, type ModuleContext } from '#core';
import type { VoiceState } from 'discord.js';
import { MusicRepository } from './repository.js';
import { musicFor } from './service.js';
import { voiceFor } from './voice.js';

/**
 * After a (re)start: continue the music that was playing, then go back to
 * every other 24/7 channel this process serves.
 */
const ready = defineEvent('clientReady', async (ctx) => {
  const resumed = await musicFor(ctx).restoreAll();
  const voice = voiceFor(ctx);
  for (const state of new MusicRepository(ctx.db).stayingGuilds()) {
    if (!resumed.has(state.guildId)) await voice.returnHome(state.guildId);
  }
});

/**
 * Someone moved or disconnected the bot in Discord. Moving it makes the new
 * channel its home; disconnecting it counts as `/leave`. Moves the bot makes
 * itself (music in another channel, returning home) are not counted.
 */
function botMoved(ctx: ModuleContext, before: VoiceState, after: VoiceState): void {
  const guildId = after.guild.id;
  const repo = new MusicRepository(ctx.db);
  const voice = voiceFor(ctx);
  if (after.channelId === null && before.channelId !== null) {
    if (voice.consumeLeaving(guildId)) return;
    if (repo.stop(guildId, Date.now())) {
      ctx.logger.info(
        { guildId, channelId: before.channelId },
        'disconnected by a member; 24/7 off',
      );
    }
    return;
  }
  if (!after.channelId || after.channelId === before.channelId) return;
  if (voice.isOwnMove(guildId, after.channelId)) return;
  voice.noteMoved(guildId, after.channelId);
  const state = repo.get(guildId);
  if (state?.is247 && before.channelId === state.homeChannelId) {
    repo.moveHome(guildId, after.channelId, Date.now());
  }
}

/** Music stops after a while when nobody is left to hear it. */
function checkListeners(ctx: ModuleContext, state: VoiceState): void {
  const player = musicFor(ctx).get(state.guild.id);
  if (!player) return;
  const channel = state.guild.members.me?.voice.channel;
  if (!channel) return;
  const listeners = channel.members.filter((member) => !member.user.bot).size;
  player.setAlone(listeners === 0);
}

const voiceChanged = defineEvent('voiceStateUpdate', (ctx, before, after) => {
  if (after.id === ctx.client.user?.id) botMoved(ctx, before, after);
  checkListeners(ctx, after);
});

/** A deleted home channel ends 24/7 (SPEC §10). */
const channelDeleted = defineEvent('channelDelete', (ctx, channel) => {
  if (channel.isDMBased()) return;
  const repo = new MusicRepository(ctx.db);
  const state = repo.get(channel.guild.id);
  if (state?.is247 && state.homeChannelId === channel.id) {
    repo.stop(channel.guild.id, Date.now());
    ctx.logger.info(
      { guildId: channel.guild.id, channelId: channel.id },
      '24/7 channel deleted; 24/7 off',
    );
  }
});

export const events = [ready, voiceChanged, channelDeleted];
