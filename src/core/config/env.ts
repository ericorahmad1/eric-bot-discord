import { existsSync } from 'node:fs';
import { z } from 'zod';

const snowflake = z.string().regex(/^\d{17,20}$/, 'must be a Discord ID (17-20 digits)');

/** Comma-separated list of Discord IDs. Empty string becomes an empty list. */
const snowflakeList = z
  .string()
  .default('')
  .transform((value) =>
    value
      .split(',')
      .map((part) => part.trim())
      .filter((part) => part.length > 0),
  )
  .pipe(z.array(snowflake));

/** Environment every bot needs, regardless of which modules are enabled. */
export const baseEnvSchema = z.object({
  NODE_ENV: z.enum(['development', 'production']).default('development'),
  LOG_LEVEL: z.enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace']).default('info'),
  DISCORD_TOKEN: z.string().min(50, 'looks too short for a bot token'),
  DISCORD_CLIENT_ID: snowflake,
  DEV_GUILD_ID: snowflake,
  OWNER_IDS: snowflakeList.refine((ids) => ids.length > 0, 'at least one owner ID is required'),
  ALLOWED_GUILD_IDS: snowflakeList,
  DATABASE_PATH: z.string().optional(),
  BACKUP_DIR: z.string().default('./data/backups'),
  MONITOR_CHANNEL_ID: snowflake.optional(),
});

export type BaseEnv = z.infer<typeof baseEnvSchema>;

/** Treat `KEY=` (empty value) the same as an unset variable. */
export function cleanEnv(source: NodeJS.ProcessEnv): Record<string, string> {
  const result: Record<string, string> = {};
  for (const [key, value] of Object.entries(source)) {
    if (value !== undefined && value.trim() !== '') result[key] = value.trim();
  }
  return result;
}

export class EnvError extends Error {
  constructor(
    message: string,
    readonly issues: string[],
  ) {
    super(`${message}\n${issues.map((issue) => `  - ${issue}`).join('\n')}`);
    this.name = 'EnvError';
  }
}

export function formatIssues(error: z.ZodError, input: Record<string, string> = {}): string[] {
  return error.issues.map((issue) => {
    const key = issue.path.join('.') || '(root)';
    const missing = issue.code === 'invalid_type' && !(String(issue.path[0]) in input);
    return `${key}: ${missing ? 'not set' : issue.message}`;
  });
}

export function parseBaseEnv(source: NodeJS.ProcessEnv = process.env): BaseEnv {
  const input = cleanEnv(source);
  const result = baseEnvSchema.safeParse(input);
  if (!result.success) {
    throw new EnvError(
      'Invalid environment. Check your .env file (see .env.example).',
      formatIssues(result.error, input),
    );
  }
  return result.data;
}

/** Loads `.env` from the working directory when present (local development). */
export function loadDotEnv(path = '.env'): void {
  if (existsSync(path)) process.loadEnvFile(path);
}
