import { defineModule } from '#core';
import { GatewayIntentBits, PermissionFlagsBits } from 'discord.js';
import { codehelperCommand } from './commands/codehelper.js';
import { components } from './components.js';
import { events } from './events.js';
import { settings } from './settings.js';
import { clearTimers } from './suggest.js';

export default defineModule({
  name: 'codehelper',
  label: 'Saran Thread Kode',
  emoji: '💻',
  description: 'Menawarkan thread untuk pesan dengan blok kode panjang',
  intents: [GatewayIntentBits.GuildMessages, GatewayIntentBits.MessageContent],
  permissions: [PermissionFlagsBits.CreatePublicThreads, PermissionFlagsBits.SendMessagesInThreads],
  settings,
  defaultEnabled: false,
  commands: [codehelperCommand],
  components,
  events,
  dispose: () => clearTimers(),
});
