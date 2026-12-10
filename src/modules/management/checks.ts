import { selfRef, type BotConfig } from '#core';
import { PermissionFlagsBits, type PermissionsBitField } from 'discord.js';

/**
 * Roles with these permissions can run the server. Only the server owner or a
 * bot owner may hand them out with /role, so an admin cannot escalate others.
 */
export const STAFF_PERMISSIONS = [
  PermissionFlagsBits.Administrator,
  PermissionFlagsBits.ManageGuild,
  PermissionFlagsBits.ManageRoles,
  PermissionFlagsBits.ManageChannels,
  PermissionFlagsBits.ManageWebhooks,
  PermissionFlagsBits.BanMembers,
  PermissionFlagsBits.KickMembers,
  PermissionFlagsBits.ModerateMembers,
  PermissionFlagsBits.ManageMessages,
  PermissionFlagsBits.MentionEveryone,
] as const;

export function isStaffRole(permissions: Readonly<PermissionsBitField>): boolean {
  return STAFF_PERMISSIONS.some((flag) => permissions.has(flag, false));
}

/** Plain facts taken from Discord objects by the /role command. */
export interface RoleFacts {
  guildId: string;
  roleId: string;
  /** Bot, booster or integration role: Discord manages it. */
  roleManaged: boolean;
  rolePosition: number;
  roleIsStaff: boolean;
  botTopRole: number;
  actorId: string;
  actorTopRole: number;
  /** Server owner or bot owner. */
  actorIsBoss: boolean;
  targetId: string;
  /** null when the user is not in the server. */
  targetTopRole: number | null;
}

export type RoleProblem =
  | 'everyone'
  | 'managed'
  | 'not-member'
  | 'role-above-bot'
  | 'staff-role'
  | 'role-above-actor'
  | 'target-above-actor';

/** Whether the role may be given to / taken from the target. Returns why not, or null. */
export function checkRole(facts: RoleFacts): RoleProblem | null {
  if (facts.roleId === facts.guildId) return 'everyone';
  if (facts.roleManaged) return 'managed';
  if (facts.targetTopRole === null) return 'not-member';
  if (facts.rolePosition >= facts.botTopRole) return 'role-above-bot';
  if (facts.actorIsBoss) return null;
  if (facts.roleIsStaff) return 'staff-role';
  if (facts.rolePosition >= facts.actorTopRole) return 'role-above-actor';
  if (facts.targetId !== facts.actorId && facts.targetTopRole >= facts.actorTopRole) {
    return 'target-above-actor';
  }
  return null;
}

export function roleProblemText(
  problem: RoleProblem,
  persona: Pick<BotConfig['persona'], 'selfReference'>,
): string {
  const me = selfRef(persona);
  switch (problem) {
    case 'everyone':
      return 'Role @everyone dimiliki semua member dan tidak bisa diberikan atau dicabut.';
    case 'managed':
      return 'Role itu diatur oleh Discord (role bot, booster, atau integrasi) dan tidak bisa diberikan manual.';
    case 'not-member':
      return 'User itu bukan member server ini.';
    case 'role-above-bot':
      return `Role itu sama atau lebih tinggi dari role ${me}. Pindahkan role bot ke atas di Server Settings → Roles.`;
    case 'staff-role':
      return 'Role itu punya izin pengelola (admin/moderasi). Hanya pemilik server atau owner bot yang bisa memberikan atau mencabutnya.';
    case 'role-above-actor':
      return 'Role itu sama atau lebih tinggi dari role tertinggimu.';
    case 'target-above-actor':
      return 'Role user itu sama atau lebih tinggi dari role kamu.';
  }
}
