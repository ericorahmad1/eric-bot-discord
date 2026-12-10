export type TargetAction = 'warn' | 'timeout' | 'kick' | 'ban';

/** Plain facts about who acts on whom, taken from Discord objects by the command. */
export interface TargetFacts {
  actorId: string;
  /** Position of the actor's highest role. */
  actorTopRole: number;
  actorIsBotOwner: boolean;
  guildOwnerId: string;
  botId: string;
  botTopRole: number;
  ownerIds: readonly string[];
  targetId: string;
  /** Position of the target's highest role; null when the user is not in the server. */
  targetTopRole: number | null;
}

/**
 * Who may be acted on. Returns the reason (Indonesian, shown to the moderator)
 * or null when allowed. Discord enforces some of this too; checking first
 * gives a clear message instead of an API error.
 */
export function checkTarget(action: TargetAction, facts: TargetFacts): string | null {
  if (facts.targetId === facts.actorId)
    return 'Kamu tidak bisa memakai perintah ini pada dirimu sendiri.';
  if (facts.targetId === facts.botId)
    return 'Saya tidak bisa melakukan itu pada diri saya sendiri.';
  if (facts.targetId === facts.guildOwnerId)
    return 'Pemilik server tidak bisa dikenai tindakan ini.';
  if (facts.ownerIds.includes(facts.targetId) && !facts.actorIsBotOwner) {
    return 'Owner bot tidak bisa dikenai tindakan ini.';
  }
  if (facts.targetTopRole === null) {
    return action === 'ban' ? null : 'User itu bukan member server ini.';
  }
  const actorIsBoss = facts.actorIsBotOwner || facts.actorId === facts.guildOwnerId;
  if (!actorIsBoss && facts.targetTopRole >= facts.actorTopRole) {
    return 'Role user itu sama atau lebih tinggi dari role kamu.';
  }
  if (action !== 'warn' && facts.targetTopRole >= facts.botTopRole) {
    return 'Role user itu sama atau lebih tinggi dari role bot. Pindahkan role bot ke atas di Server Settings → Roles.';
  }
  return null;
}
