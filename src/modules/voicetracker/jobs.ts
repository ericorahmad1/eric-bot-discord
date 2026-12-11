import { defineJob } from '#core';
import { syncAll, trackerFor } from './tracker.js';

/** Every minute: heartbeat, and repair sessions after a missed event or a module switch. */
export const syncJob = defineJob({
  name: 'voicetracker-sync',
  intervalMs: 60_000,
  run(ctx) {
    syncAll(ctx, false);
  },
});

/** Daily: deletes sessions older than 180 days. */
export const cleanupJob = defineJob({
  name: 'voicetracker-cleanup',
  intervalMs: 86_400_000,
  runOnStart: true,
  run(ctx) {
    const removed = trackerFor(ctx).cleanup();
    if (removed > 0) ctx.logger.info({ removed }, 'old voice sessions removed');
  },
});

export const jobs = [syncJob, cleanupJob];
