import { defineModule } from '#core';
import { PermissionFlagsBits } from 'discord.js';
import { z } from 'zod';
import { askCommand } from './commands/ask.js';
import { forgetCommand } from './commands/forget.js';
import { summaryCommand } from './commands/summary.js';
import { converse } from './conversation.js';
import { jobs } from './jobs.js';
import { migrations } from './migrations/index.js';

export default defineModule({
  name: 'ai',
  label: 'AI',
  emoji: '🤖',
  description: 'Tanya jawab dengan AI (Gemini) dan ringkasan obrolan channel',
  permissions: [PermissionFlagsBits.ReadMessageHistory],
  // The module stays off until GEMINI_API_KEY is set (SPEC §12).
  env: z.object({
    GEMINI_API_KEY: z.string().min(20),
    GEMINI_MODEL: z
      .string()
      .regex(/^[a-z0-9][a-z0-9.-]*$/, 'model name like gemini-3.8-flash')
      .default('gemini-3.8-flash'),
  }),
  migrations,
  commands: [askCommand, summaryCommand, forgetCommand],
  conversation: converse,
  jobs,
});
