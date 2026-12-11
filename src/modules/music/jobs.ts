import { defineJob } from '#core';
import { musicFor } from './service.js';

/** YouTube changes often; a stale yt-dlp is the most common reason music stops working. */
export const updateYtDlp = defineJob({
  name: 'ytdlp-update',
  intervalMs: 24 * 60 * 60_000,
  runOnStart: true,
  run: (ctx) => musicFor(ctx).ytdlp.update(),
});

/** Remembers how far each track got, so a crash loses at most 15 seconds (SPEC §10). */
export const savePositions = defineJob({
  name: 'music-save-position',
  intervalMs: 15_000,
  run: (ctx) => musicFor(ctx).savePositions(),
});

export const jobs = [updateYtDlp, savePositions];
