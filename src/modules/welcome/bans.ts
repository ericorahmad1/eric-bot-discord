import type { ModuleContext } from '#core';
import { PermissionFlagsBits, type Guild } from 'discord.js';

/** How long to wait after a member leaves, so a ban event sent just after can arrive. */
export const timing = { settleMs: 3_000 };

const REMEMBER_MS = 60_000;

/** Bans seen through `guildBanAdd` in the last minute, per module context. */
const recent = new WeakMap<ModuleContext, Map<string, number>>();

function bansOf(ctx: ModuleContext): Map<string, number> {
  let bans = recent.get(ctx);
  if (!bans) {
    bans = new Map();
    recent.set(ctx, bans);
  }
  return bans;
}

export function rememberBan(ctx: ModuleContext, guildId: string, userId: string): void {
  const bans = bansOf(ctx);
  const now = Date.now();
  for (const [key, at] of bans) if (now - at > REMEMBER_MS) bans.delete(key);
  bans.set(`${guildId}:${userId}`, now);
}

/**
 * Whether a member who just left was banned: from the ban event if it
 * arrived, otherwise by asking Discord (needs Ban Members; without it the
 * answer is "not banned", so the goodbye is sent).
 */
export async function wasBanned(
  ctx: ModuleContext,
  guild: Guild,
  userId: string,
): Promise<boolean> {
  if (bansOf(ctx).has(`${guild.id}:${userId}`)) return true;
  if (!guild.members.me?.permissions.has(PermissionFlagsBits.BanMembers)) return false;
  try {
    await guild.bans.fetch({ user: userId, force: true });
    return true;
  } catch {
    return false;
  }
}

export const settle = () => new Promise<void>((resolve) => setTimeout(resolve, timing.settleMs));
