import { Guild } from 'discord.js';

export interface GuildFilterOptions {
  mode: 'development' | 'production';
  devGuildId: string;
}

/**
 * Dev/prod split (SPEC §3): the dev process serves only the test guild, the
 * production process serves every guild except it. Events without a guild
 * (ready, DMs) reach both; the command router ignores DMs.
 */
export function createGuildFilter({
  mode,
  devGuildId,
}: GuildFilterOptions): (guildId: string | null) => boolean {
  return (guildId) => {
    if (guildId === null) return true;
    return mode === 'development' ? guildId === devGuildId : guildId !== devGuildId;
  };
}

/** Whether a guild may keep the bot (ALLOWED_GUILD_IDS empty = any guild). */
export function isAllowedGuild(
  guildId: string,
  allowed: readonly string[],
  devGuildId: string,
): boolean {
  return allowed.length === 0 || guildId === devGuildId || allowed.includes(guildId);
}

/** Best-effort guild id of a gateway event, from its first argument that carries one. */
export function extractGuildId(args: readonly unknown[]): string | null {
  for (const arg of args) {
    if (arg instanceof Guild) return arg.id;
    if (typeof arg !== 'object' || arg === null) continue;
    const candidate = arg as { guildId?: unknown; guild?: { id?: unknown } | null };
    if (typeof candidate.guildId === 'string') return candidate.guildId;
    if (typeof candidate.guild?.id === 'string') return candidate.guild.id;
  }
  return null;
}
