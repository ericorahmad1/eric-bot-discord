import { z } from 'zod';

export const settings = z.object({
  /** null = follow the bot's default (`botConfig.audit.storeMessageContent`). */
  storeMessageContent: z.boolean().nullable().default(null),
});

export type AuditSettings = z.infer<typeof settings>;
