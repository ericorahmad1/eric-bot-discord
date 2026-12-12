import { defineModule } from '#core';
import { z } from 'zod';
import { triggerCommand } from './commands/trigger.js';
import { settings } from './settings.js';

export default defineModule({
  name: 'webhooks',
  label: 'Webhook',
  emoji: '🔗',
  description: 'Kirim trigger ke n8n atau otomasi lain: /trigger',
  // The module stays off until WEBHOOK_SIGNING_SECRET is set (SPEC §12).
  env: z.object({
    WEBHOOK_SIGNING_SECRET: z.string().min(32, 'at least 32 characters, e.g. openssl rand -hex 32'),
    // "true" allows http:// URLs, e.g. n8n next to the bot in Docker (http://n8n:5678/...).
    WEBHOOK_ALLOW_HTTP: z.enum(['true', 'false']).default('false'),
  }),
  settings,
  commands: [triggerCommand],
});
