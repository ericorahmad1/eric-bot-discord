import { defineJob } from '#core';
import { aiFor } from './service.js';

/** Deletes expired memory (24 hours in `short`, 90 days in `persistent`) and old usage. */
export const cleanupMemory = defineJob({
  name: 'ai-cleanup',
  intervalMs: 60 * 60_000,
  runOnStart: true,
  run(ctx) {
    const removed = aiFor(ctx).cleanup();
    if (removed > 0) ctx.logger.info({ removed }, 'AI memory cleaned up');
  },
});

export const jobs = [cleanupMemory];
