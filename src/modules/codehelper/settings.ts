import { z } from 'zod';

export const MIN_LINES_DEFAULT = 25;

/** Per-guild codehelper settings. */
export const settings = z.object({
  /** A code block with at least this many lines gets the suggestion. */
  minLines: z.number().int().min(5).max(500).default(MIN_LINES_DEFAULT),
  /** Channels where it watches; empty = every text channel. */
  channelIds: z.array(z.string()).max(25).default([]),
});

export type CodeHelperSettings = z.infer<typeof settings>;
