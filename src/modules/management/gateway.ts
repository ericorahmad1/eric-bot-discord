import { defineEvent } from '#core';
import { LockRepository } from './repository.js';

/** A deleted channel cannot be unlocked; forget its saved permissions. */
export const forgetDeletedChannel = defineEvent('channelDelete', (ctx, channel) => {
  if (channel.isDMBased()) return Promise.resolve();
  new LockRepository(ctx.db).delete(channel.guild.id, channel.id);
  return Promise.resolve();
});
