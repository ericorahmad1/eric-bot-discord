import { defineModule } from '#core';
import { GatewayIntentBits, Partials, PermissionFlagsBits } from 'discord.js';
import { welcomeCommand } from './commands/welcome.js';
import { events } from './events.js';
import { settings } from './settings.js';

export default defineModule({
  name: 'welcome',
  label: 'Welcome',
  emoji: '👋',
  description: 'Pesan sambutan & perpisahan, DM member baru, dan auto-role',
  // GuildModeration: ban events, so banned members get no goodbye.
  intents: [GatewayIntentBits.GuildMembers, GatewayIntentBits.GuildModeration],
  // guildMemberRemove for members the bot has not cached.
  partials: [Partials.GuildMember],
  permissions: [PermissionFlagsBits.ManageRoles],
  settings,
  commands: [welcomeCommand],
  events,
});
