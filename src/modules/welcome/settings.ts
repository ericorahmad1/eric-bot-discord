import { z } from 'zod';

/** Longest custom text an admin can save (an embed allows 4096; placeholders grow it). */
export const TEXT_MAX = 1500;

const text = z.string().min(1).max(TEXT_MAX).nullable().default(null);

/**
 * Per-guild welcome settings. The channel itself lives in the framework column
 * `guild_configs.welcome_channel_id`. A null text means "use the default".
 */
export const settings = z.object({
  welcomeText: text,
  goodbyeEnabled: z.boolean().default(true),
  goodbyeText: text,
  dmEnabled: z.boolean().default(false),
  dmText: text,
  /** null = auto-role off. */
  autoRoleId: z.string().nullable().default(null),
});

export type WelcomeSettings = z.infer<typeof settings>;
