import { defineModule } from '#core';
import { PermissionFlagsBits } from 'discord.js';
import { tiketCommand } from './commands/tiket.js';
import { components } from './components.js';
import { events } from './events.js';
import { migrations } from './migrations/index.js';
import { settings } from './settings.js';

export default defineModule({
  name: 'tickets',
  label: 'Tiket',
  emoji: '🎫',
  description: 'Tiket bantuan lewat thread pribadi dengan staff: /tiket',
  permissions: [
    PermissionFlagsBits.CreatePrivateThreads,
    PermissionFlagsBits.SendMessagesInThreads,
    PermissionFlagsBits.ManageThreads,
  ],
  settings,
  migrations,
  commands: [tiketCommand],
  components,
  events,
});
