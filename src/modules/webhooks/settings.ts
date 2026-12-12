import { z } from 'zod';

export const MAX_TRIGGERS = 25;
export const DESCRIPTION_MAX = 100;

export const trigger = z.object({
  name: z.string(),
  /** Destination; contains n8n's secret webhook path, so it is only shown masked. */
  url: z.string(),
  description: z.string().max(DESCRIPTION_MAX).nullable().default(null),
});

/** Per-guild named triggers. */
export const settings = z.object({
  triggers: z.array(trigger).max(MAX_TRIGGERS).default([]),
});

export type Trigger = z.infer<typeof trigger>;
export type WebhooksSettings = z.infer<typeof settings>;
