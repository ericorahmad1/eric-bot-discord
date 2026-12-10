import { defineModule } from '#core';
import { PermissionFlagsBits } from 'discord.js';
import { banCommand } from './commands/ban.js';
import { kickCommand } from './commands/kick.js';
import { purgeCommand } from './commands/purge.js';
import { timeoutCommand } from './commands/timeout.js';
import { warnCommand } from './commands/warn.js';
import { warningsCommand } from './commands/warnings.js';
import './events.js';
import { migrations } from './migrations/index.js';

export default defineModule({
  name: 'moderation',
  label: 'Moderasi',
  emoji: '🛡️',
  description: 'Peringatan, timeout, kick, ban, dan hapus pesan massal',
  permissions: [
    PermissionFlagsBits.ModerateMembers,
    PermissionFlagsBits.KickMembers,
    PermissionFlagsBits.BanMembers,
    PermissionFlagsBits.ManageMessages,
    PermissionFlagsBits.ReadMessageHistory,
  ],
  migrations,
  commands: [warnCommand, warningsCommand, timeoutCommand, kickCommand, banCommand, purgeCommand],
});
