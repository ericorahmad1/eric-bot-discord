import { defineModule } from '#core';
import { GatewayIntentBits, PermissionFlagsBits } from 'discord.js';
import { z } from 'zod';
import { controlCommands } from './commands/controls.js';
import { playCommand } from './commands/play.js';
import { joinCommand, leaveCommand } from './commands/stay.js';
import { components } from './components.js';
import { events } from './events.js';
import { jobs } from './jobs.js';
import { migrations } from './migrations/index.js';
import { musicFor } from './service.js';
import { voiceFor } from './voice.js';

export default defineModule({
  name: 'music',
  label: 'Musik',
  emoji: '🎵',
  description: 'Putar musik dari YouTube, YouTube Music, dan SoundCloud; bot bisa di voice 24 jam',
  intents: [GatewayIntentBits.GuildVoiceStates],
  permissions: [PermissionFlagsBits.Connect, PermissionFlagsBits.Speak, PermissionFlagsBits.UseVAD],
  // Only needed when the programs are not on PATH (the Docker image has both).
  env: z.object({
    YTDLP_PATH: z.string().min(1).default('yt-dlp'),
    FFMPEG_PATH: z.string().min(1).default('ffmpeg'),
  }),
  migrations,
  commands: [playCommand, ...controlCommands, joinCommand, leaveCommand],
  components,
  events,
  jobs,
  dispose(ctx) {
    musicFor(ctx).destroyAll();
    voiceFor(ctx).destroyAll();
  },
});
