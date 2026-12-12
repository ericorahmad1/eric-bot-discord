import { defineJob } from '#core';
import { sweep } from './voice.js';

/** Safety net for missed voice events: deletes empty temp channels. */
export const sweepJob = defineJob({
  name: 'tempvoice-sweep',
  intervalMs: 5 * 60_000,
  run: (ctx) => sweep(ctx),
});

export const jobs = [sweepJob];
