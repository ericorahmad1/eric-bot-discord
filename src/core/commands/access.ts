import { PermissionFlagsBits, type PermissionsBitField } from 'discord.js';
import type { BotConfig } from '../config/bot-config.js';
import type { GuildConfig } from '../database/guild-repository.js';
import type { AccessLevel } from './types.js';

export interface AccessSubject {
  userId: string;
  roleIds: readonly string[];
  permissions: Readonly<PermissionsBitField> | null;
}

export interface AccessPolicy {
  ownerIds: readonly string[];
  guildConfig: Pick<GuildConfig, 'adminRoleId' | 'modRoleId'>;
  botConfig: Pick<BotConfig, 'access'>;
}

const RANK: Record<AccessLevel, number> = { everyone: 0, mod: 1, admin: 2, owner: 3 };

/** Highest level a member holds. Pure function so the rules are easy to test (SPEC §8.2). */
export function resolveAccessLevel(subject: AccessSubject, policy: AccessPolicy): AccessLevel {
  if (policy.ownerIds.includes(subject.userId)) return 'owner';
  const trust = policy.botConfig.access.trustDiscordPermissions;
  const has = (role: string | null) => role !== null && subject.roleIds.includes(role);
  const can = (flag: bigint) => trust && subject.permissions?.has(flag) === true;

  if (has(policy.guildConfig.adminRoleId) || can(PermissionFlagsBits.ManageGuild)) return 'admin';
  if (has(policy.guildConfig.modRoleId) || can(PermissionFlagsBits.ModerateMembers)) return 'mod';
  return 'everyone';
}

export function hasAccess(
  required: AccessLevel,
  subject: AccessSubject,
  policy: AccessPolicy,
): boolean {
  return RANK[resolveAccessLevel(subject, policy)] >= RANK[required];
}

export function maxAccess(levels: readonly AccessLevel[]): AccessLevel {
  return levels.reduce<AccessLevel>(
    (best, level) => (RANK[level] > RANK[best] ? level : best),
    'everyone',
  );
}

export function minAccess(levels: readonly AccessLevel[]): AccessLevel {
  return levels.reduce<AccessLevel>(
    (low, level) => (RANK[level] < RANK[low] ? level : low),
    'owner',
  );
}

export const ACCESS_LABEL: Record<AccessLevel, string> = {
  everyone: 'semua member',
  mod: 'moderator',
  admin: 'admin',
  owner: 'owner bot',
};
