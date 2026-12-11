import { defineModule } from '#core';
import { PermissionFlagsBits } from 'discord.js';
import { remindCommand } from './commands/remind.js';
import { remindersCommand } from './commands/reminders.js';
import { jobs } from './jobs.js';
import { migrations } from './migrations/index.js';

export default defineModule({
  name: 'reminders',
  label: 'Pengingat',
  emoji: '⏰',
  description: 'Pengingat pribadi: /remind, /reminders',
  permissions: [PermissionFlagsBits.SendMessages],
  migrations,
  commands: [remindCommand, remindersCommand],
  jobs,
});
