import { z } from 'zod';

export const NAME_MAX = 100;
export const DEFAULT_TEMPLATE = '🔊 {nama}';

/** Per-guild tempvoice settings. A null hub means the module does nothing. */
export const settings = z.object({
  hubChannelId: z.string().nullable().default(null),
  /** `{nama}` becomes the owner's display name. */
  nameTemplate: z.string().min(1).max(NAME_MAX).default(DEFAULT_TEMPLATE),
  /** 0 = no limit. */
  defaultLimit: z.number().int().min(0).max(99).default(0),
});

export type TempVoiceSettings = z.infer<typeof settings>;
