import { defineModule } from '#core';
import { GatewayIntentBits, Partials, PermissionFlagsBits } from 'discord.js';
import { subscribeToBus } from './bus.js';
import { auditCommand } from './commands/audit.js';
import { gatewayEvents } from './events/gateway.js';
import { retentionJob } from './jobs/retention.js';
import { migrations } from './migrations/index.js';
import { settings } from './settings.js';

export default defineModule({
  name: 'audit',
  label: 'Audit Log',
  emoji: '📋',
  description:
    'Catatan aktivitas server: pesan dihapus/diedit, member keluar-masuk, voice, role, channel, ban',
  intents: [
    GatewayIntentBits.GuildMembers,
    GatewayIntentBits.GuildVoiceStates,
    GatewayIntentBits.GuildModeration,
  ],
  // Lets delete/edit events fire for messages the bot has not cached (content then unknown).
  partials: [Partials.Message, Partials.Channel, Partials.GuildMember],
  permissions: [PermissionFlagsBits.ViewAuditLog],
  settings,
  migrations,
  commands: [auditCommand],
  events: gatewayEvents,
  jobs: [retentionJob],
  init(ctx) {
    subscribeToBus(ctx);
  },
});
