import { defineModule } from '#core';
import { GatewayIntentBits, PermissionFlagsBits } from 'discord.js';
import { tempvoiceCommand } from './commands/tempvoice.js';
import { vcCommand } from './commands/vc.js';
import { events } from './events.js';
import { jobs } from './jobs.js';
import { migrations } from './migrations/index.js';
import { settings } from './settings.js';

export default defineModule({
  name: 'tempvoice',
  label: 'Voice Sementara',
  emoji: '🔊',
  description: 'Masuk ke hub untuk membuat voice channel sendiri: /vc, /tempvoice',
  intents: [GatewayIntentBits.GuildVoiceStates],
  // Manage Roles = "Manage Permissions" on the channels it makes (owner access, /vc kunci).
  permissions: [
    PermissionFlagsBits.ManageChannels,
    PermissionFlagsBits.MoveMembers,
    PermissionFlagsBits.ManageRoles,
  ],
  settings,
  migrations,
  commands: [tempvoiceCommand, vcCommand],
  events,
  jobs,
});
