import { defineModule } from '#core';
import { helloCommand } from './commands/hello.js';
import { migrations } from './migrations/index.js';
import { settings } from './settings.js';

export default defineModule({
  name: '__module__',
  label: '__Module__', // shown to users; use a friendly Indonesian name, e.g. 'Pengingat'
  // emoji: '⏰',
  description: '__description__',
  // intents: [GatewayIntentBits.GuildVoiceStates],      // gateway intents this module needs
  // permissions: [PermissionFlagsBits.SendMessages],    // bot permissions (invite URL + /status)
  // env: z.object({ MY_API_KEY: z.string().min(10) }),  // module is switched off until these are set
  settings,
  migrations,
  commands: [helloCommand],
});
