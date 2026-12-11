import { defineModule } from '#core';
import { PermissionFlagsBits } from 'discord.js';
import { rolepanelCommand } from './commands/rolepanel.js';
import { toggleButton } from './components.js';
import { events } from './events.js';
import { migrations } from './migrations/index.js';

export default defineModule({
  name: 'reactionroles',
  label: 'Panel Role',
  emoji: '🏷️',
  description: 'Panel tombol agar member bisa mengambil dan melepas role sendiri',
  permissions: [PermissionFlagsBits.ManageRoles],
  migrations,
  commands: [rolepanelCommand],
  components: [toggleButton],
  events,
});
