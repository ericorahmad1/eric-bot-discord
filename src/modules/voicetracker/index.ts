import { defineModule } from '#core';
import { GatewayIntentBits } from 'discord.js';
import { voicetimeCommand } from './commands/voicetime.js';
import { events } from './events.js';
import { jobs } from './jobs.js';
import { migrations } from './migrations/index.js';

export default defineModule({
  name: 'voicetracker',
  label: 'Waktu Voice',
  emoji: '🎙️',
  description: 'Mencatat berapa lama member di voice channel: /voicetime',
  intents: [GatewayIntentBits.GuildVoiceStates],
  migrations,
  commands: [voicetimeCommand],
  events,
  jobs,
});
