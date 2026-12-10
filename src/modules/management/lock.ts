import type { PermissionOverwriteOptions, PermissionsString } from 'discord.js';

/** allow, deny, or inherit (no overwrite for that permission). */
export type FlagState = boolean | null;

/** What one permission overwrite looked like before the lock, for the flags the lock touches. */
export interface OverwriteSnapshot {
  existed: boolean;
  flags: Partial<Record<PermissionsString, FlagState>>;
}

export interface LockSnapshot {
  everyone: OverwriteSnapshot;
  bot: OverwriteSnapshot;
}

/** Denied for @everyone while a channel is locked. The first flag decides "already closed". */
export function lockFlags(isVoice: boolean): PermissionsString[] {
  return isVoice
    ? ['Connect', 'SendMessages']
    : ['SendMessages', 'SendMessagesInThreads', 'CreatePublicThreads', 'CreatePrivateThreads'];
}

/** Allowed for the bot itself, so it can still post in a locked channel. */
export const BOT_FLAGS: PermissionsString[] = ['ViewChannel', 'SendMessages', 'EmbedLinks'];

interface BitsLike {
  has(flag: PermissionsString, checkAdmin?: boolean): boolean;
}

export interface OverwriteLike {
  allow: BitsLike;
  deny: BitsLike;
}

export function snapshot(
  overwrite: OverwriteLike | undefined,
  flags: readonly PermissionsString[],
): OverwriteSnapshot {
  const result: OverwriteSnapshot = { existed: overwrite !== undefined, flags: {} };
  for (const flag of flags) {
    result.flags[flag] = !overwrite
      ? null
      : overwrite.allow.has(flag, false)
        ? true
        : overwrite.deny.has(flag, false)
          ? false
          : null;
  }
  return result;
}

export function setAll(
  flags: readonly PermissionsString[],
  value: boolean,
): PermissionOverwriteOptions {
  return Object.fromEntries(flags.map((flag) => [flag, value]));
}

/** True when members already cannot write (or join) there without the bot's lock. */
export function alreadyClosed(
  everyone: OverwriteSnapshot,
  flags: readonly PermissionsString[],
): boolean {
  const first = flags[0];
  return first !== undefined && everyone.flags[first] === false;
}
