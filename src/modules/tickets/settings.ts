import { z } from 'zod';

/** Per-guild ticket settings. A null channel means members cannot open tickets. */
export const settings = z.object({
  /** Text channel holding the panel; tickets are private threads in it. */
  channelId: z.string().nullable().default(null),
  /** The panel message, so it can be replaced or removed. */
  panelMessageId: z.string().nullable().default(null),
  /** Role pinged in new tickets and allowed to close them; null = the mod role from /setup. */
  staffRoleId: z.string().nullable().default(null),
});

export type TicketsSettings = z.infer<typeof settings>;
