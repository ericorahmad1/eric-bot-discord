import { selfRef, type BotConfig } from '#core';
import { PermissionFlagsBits, type PermissionsBitField } from 'discord.js';

/**
 * Every new member gets the auto-role, so it must never carry these. Kept in
 * step with the management module's list (modules cannot import each other).
 */
const STAFF_PERMISSIONS = [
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

/** Plain facts about the role, taken from Discord objects. */
export interface AutoRoleFacts {
  guildId: string;
  roleId: string;
  /** Bot, booster or integration role. */
  managed: boolean;
  position: number;
  isStaff: boolean;
  botTopRole: number;
  /**
   * Highest role of the admin choosing it; null when it is not checked (at
   * join time, or for the server owner / a bot owner).
   */
  actorTopRole: number | null;
}

export type AutoRoleProblem = 'everyone' | 'managed' | 'staff' | 'above-bot' | 'above-actor';

/** Whether the role can be handed to every new member. Returns why not, or null. */
export function checkAutoRole(facts: AutoRoleFacts): AutoRoleProblem | null {
  if (facts.roleId === facts.guildId) return 'everyone';
  if (facts.managed) return 'managed';
  if (facts.isStaff) return 'staff';
  if (facts.position >= facts.botTopRole) return 'above-bot';
  if (facts.actorTopRole !== null && facts.position >= facts.actorTopRole) return 'above-actor';
  return null;
}

export function autoRoleProblemText(
  problem: AutoRoleProblem,
  persona: Pick<BotConfig['persona'], 'selfReference'>,
): string {
  switch (problem) {
    case 'everyone':
      return 'Semua member sudah punya @everyone. Pilih role lain.';
    case 'managed':
      return 'Role itu diatur oleh Discord (role bot, booster, atau integrasi) dan tidak bisa diberikan.';
    case 'staff':
      return 'Role itu punya izin pengelola (admin/moderasi), terlalu berbahaya untuk diberikan ke setiap member baru.';
    case 'above-bot':
      return `Role itu sama atau lebih tinggi dari role ${selfRef(persona)}. Pindahkan role bot ke atas di Server Settings → Roles.`;
    case 'above-actor':
      return 'Role itu sama atau lebih tinggi dari role tertinggimu.';
  }
}
