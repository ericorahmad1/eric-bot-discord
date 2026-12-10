import { z } from 'zod';

/** Per-guild settings, stored as JSON in guild_modules.settings_json. Always give defaults. */
export const settings = z.object({
  greeting: z.string().max(100).default('Halo'),
});

export type __Module__Settings = z.infer<typeof settings>;
