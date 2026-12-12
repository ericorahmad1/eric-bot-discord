import { defineModule } from '#core';
import { PermissionFlagsBits } from 'discord.js';
import { z } from 'zod';
import { aimodeCommand } from './commands/aimode.js';
import { askCommand } from './commands/ask.js';
import { forgetCommand } from './commands/forget.js';
import { summaryCommand } from './commands/summary.js';
import { converse } from './conversation.js';
import { jobs } from './jobs.js';
import { migrations } from './migrations/index.js';
import { DEFAULT_MODELS } from './service.js';

export default defineModule({
  name: 'ai',
  label: 'AI',
  emoji: '🤖',
  description: 'Tanya jawab dengan AI (Gemini) dan ringkasan obrolan channel',
  permissions: [PermissionFlagsBits.ReadMessageHistory],
  // The module stays off until GEMINI_API_KEY is set (SPEC §12).
  env: z.object({
    GEMINI_API_KEY: z.string().min(20),
    // One model or a list tried in order, e.g. "gemini-3.6-flash,gemini-3.5-flash-lite".
    GEMINI_MODEL: z
      .string()
      .regex(
        /^\s*[a-z0-9][a-z0-9.-]*\s*(,\s*[a-z0-9][a-z0-9.-]*\s*)*$/,
        'model names separated by commas, like gemini-3.6-flash,gemini-3.5-flash-lite',
      )
      .default(DEFAULT_MODELS),
  }),
  migrations,
  commands: [askCommand, summaryCommand, forgetCommand, aimodeCommand],
  conversation: converse,
  jobs,
});
