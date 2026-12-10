import { selfRef, type BotConfig } from '#core';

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

export type TargetProblem =
  'self' | 'bot' | 'server-owner' | 'bot-owner' | 'not-member' | 'above-actor' | 'above-bot';

/**
 * Who may be acted on. Returns why not, or null when allowed. Discord enforces
 * some of this too; checking first gives a clear message instead of an API error.
 */
export function checkTarget(action: TargetAction, facts: TargetFacts): TargetProblem | null {
  if (facts.targetId === facts.actorId) return 'self';
  if (facts.targetId === facts.botId) return 'bot';
  if (facts.targetId === facts.guildOwnerId) return 'server-owner';
  if (facts.ownerIds.includes(facts.targetId) && !facts.actorIsBotOwner) return 'bot-owner';
  if (facts.targetTopRole === null) return action === 'ban' ? null : 'not-member';
  const actorIsBoss = facts.actorIsBotOwner || facts.actorId === facts.guildOwnerId;
  if (!actorIsBoss && facts.targetTopRole >= facts.actorTopRole) return 'above-actor';
  if (action !== 'warn' && facts.targetTopRole >= facts.botTopRole) return 'above-bot';
  return null;
}

/** Text shown to the moderator, in the bot's own voice. */
export function problemText(
  problem: TargetProblem,
  persona: Pick<BotConfig['persona'], 'selfReference'>,
): string {
  const me = selfRef(persona);
  switch (problem) {
    case 'self':
      return 'Kamu tidak bisa memakai perintah ini pada dirimu sendiri.';
    case 'bot':
      return `${selfRef(persona, true)} tidak bisa melakukan itu pada diri ${me} sendiri.`;
    case 'server-owner':
      return 'Pemilik server tidak bisa dikenai tindakan ini.';
    case 'bot-owner':
      return 'Owner bot tidak bisa dikenai tindakan ini.';
    case 'not-member':
      return 'User itu bukan member server ini.';
    case 'above-actor':
      return 'Role user itu sama atau lebih tinggi dari role kamu.';
    case 'above-bot':
      return `Role user itu sama atau lebih tinggi dari role ${me}. Pindahkan role bot ke atas di Server Settings → Roles.`;
  }
}
