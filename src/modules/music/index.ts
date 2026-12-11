import { defineModule } from '#core';
import { GatewayIntentBits, PermissionFlagsBits } from 'discord.js';
import { joinCommand, leaveCommand } from './commands/stay.js';
import { events } from './events.js';
import { migrations } from './migrations/index.js';
import { voiceFor } from './voice.js';

export default defineModule({
  name: 'music',
  label: 'Musik',
  emoji: '🎵',
  description: 'Bot di voice channel 24 jam (musik menyusul)',
  intents: [GatewayIntentBits.GuildVoiceStates],
  permissions: [PermissionFlagsBits.Connect, PermissionFlagsBits.Speak, PermissionFlagsBits.UseVAD],
  migrations,
  commands: [joinCommand, leaveCommand],
  events,
  dispose(ctx) {
    voiceFor(ctx).destroyAll();
  },
});
