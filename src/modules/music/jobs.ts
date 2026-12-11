import { defineJob } from '#core';
import { musicFor } from './service.js';

/** YouTube changes often; a stale yt-dlp is the most common reason music stops working. */
export const updateYtDlp = defineJob({
  name: 'ytdlp-update',
  intervalMs: 24 * 60 * 60_000,
  runOnStart: true,
  run: (ctx) => musicFor(ctx).ytdlp.update(),
});

export const jobs = [updateYtDlp];
