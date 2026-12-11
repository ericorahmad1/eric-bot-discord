import { defineEvent } from '#core';
import { MusicRepository } from './repository.js';
import { voiceFor } from './voice.js';

/** After a (re)start, go back to every 24/7 channel this process serves. */
const ready = defineEvent('clientReady', async (ctx) => {
  const voice = voiceFor(ctx);
  for (const state of new MusicRepository(ctx.db).stayingGuilds()) {
    await voice.returnHome(state.guildId);
  }
});

/**
 * Someone moved or disconnected the bot in Discord. Moving it makes the new
 * channel its home; disconnecting it counts as `/leave`.
 */
const botVoiceChanged = defineEvent('voiceStateUpdate', (ctx, before, after) => {
  if (after.id !== ctx.client.user?.id) return;
  const guildId = after.guild.id;
  const repo = new MusicRepository(ctx.db);
  if (after.channelId === null && before.channelId !== null) {
    if (voiceFor(ctx).consumeLeaving(guildId)) return;
    if (repo.stop(guildId, Date.now())) {
      ctx.logger.info(
        { guildId, channelId: before.channelId },
        'disconnected by a member; 24/7 off',
      );
    }
    return;
  }
  if (after.channelId && after.channelId !== before.channelId) {
    const state = repo.get(guildId);
    if (state?.is247 && before.channelId === state.homeChannelId) {
      repo.moveHome(guildId, after.channelId, Date.now());
    }
  }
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

export const events = [ready, botVoiceChanged, channelDeleted];
