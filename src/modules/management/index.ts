import { defineModule } from '#core';
import { PermissionFlagsBits } from 'discord.js';
import { announceCommand } from './commands/announce.js';
import { channelCommand } from './commands/channel.js';
import { roleCommand } from './commands/role.js';
import { slowmodeCommand } from './commands/slowmode.js';
import './events.js';
import { forgetDeletedChannel } from './gateway.js';
import { migrations } from './migrations/index.js';

export default defineModule({
  name: 'management',
  label: 'Manajemen Server',
  emoji: '🧰',
  description: 'Atur role member, kunci channel, slowmode, dan pengumuman',
  permissions: [
    PermissionFlagsBits.ManageRoles,
    PermissionFlagsBits.ManageChannels,
    PermissionFlagsBits.ManageThreads,
    // A bot may only deny permissions it has itself, so locking needs these too.
    PermissionFlagsBits.SendMessagesInThreads,
    PermissionFlagsBits.CreatePublicThreads,
    PermissionFlagsBits.CreatePrivateThreads,
    PermissionFlagsBits.Connect,
    // /announce may ping @everyone or roles that are not mentionable.
    PermissionFlagsBits.MentionEveryone,
  ],
  migrations,
  commands: [roleCommand, channelCommand, slowmodeCommand, announceCommand],
  events: [forgetDeletedChannel],
});
