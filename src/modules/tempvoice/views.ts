import { PermissionFlagsBits } from 'discord.js';

const NAMES = new Map<bigint, string>([
  [PermissionFlagsBits.ViewChannel, 'View Channel'],
  [PermissionFlagsBits.ManageChannels, 'Manage Channels'],
  [PermissionFlagsBits.MoveMembers, 'Move Members'],
  [PermissionFlagsBits.Connect, 'Connect'],
  [PermissionFlagsBits.ManageRoles, 'Manage Permissions'],
]);

/** "**Manage Channels**, **Move Members**". */
export const permissionNames = (permissions: readonly bigint[]) =>
  permissions.map((p) => `**${NAMES.get(p) ?? String(p)}**`).join(', ');
