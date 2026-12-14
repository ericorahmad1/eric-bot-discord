import type { QueueItem } from './track.js';

/** The two controls that may need a vote (SPEC §10). */
export type VoteAction = 'skip' | 'stop';

/** Who is asking, and what the guild looks like right now. */
export interface SkipRequest {
  /** `BotConfig.music.skipRule`. */
  rule: 'open' | 'dj-vote';
  memberId: string;
  /** Mod level or higher (owners, admins and mods). */
  isMod: boolean;
  memberRoleIds: ReadonlySet<string>;
  /** `/setup role dj`, or null when none is set. */
  djRoleId: string | null;
  /** Who asked for the track that is playing. */
  requesterId: string | null;
  /** Human members in the bot's voice channel; the caller is one of them. */
  listenerIds: readonly string[];
}

/** Direct listeners up to this many may skip and stop without a vote. */
export const SMALL_AUDIENCE = 2;

/** Votes that pass: more than half of the listeners. */
export const votesNeeded = (listeners: number): number => Math.floor(listeners / 2) + 1;

/** Whether the caller acts at once or only adds a vote. */
export function needsVote(request: SkipRequest): boolean {
  if (request.rule === 'open') return false;
  if (request.isMod) return false;
  if (request.djRoleId && request.memberRoleIds.has(request.djRoleId)) return false;
  if (request.requesterId === request.memberId) return false;
  return request.listenerIds.length > SMALL_AUDIENCE;
}

export type VoteResult =
  | { status: 'counted' | 'already'; count: number; needed: number }
  | { status: 'passed'; count: number; needed: number };

/**
 * Votes for the track that is playing. They are dropped when the track
 * changes, and a vote only counts while its voter is still listening, so a
 * vote lasts at most as long as the track (no separate timer).
 */
export class VoteBox {
  private item: QueueItem | null = null;
  private readonly voters: Record<VoteAction, Set<string>> = {
    skip: new Set(),
    stop: new Set(),
  };

  add(
    action: VoteAction,
    item: QueueItem,
    memberId: string,
    listenerIds: readonly string[],
  ): VoteResult {
    if (this.item !== item) {
      this.clear();
      this.item = item;
    }
    const voters = this.voters[action];
    const already = voters.has(memberId);
    voters.add(memberId);
    const listening = new Set(listenerIds);
    const count = [...voters].filter((id) => listening.has(id)).length;
    const needed = votesNeeded(listenerIds.length);
    if (count >= needed) {
      this.clear();
      return { status: 'passed', count, needed };
    }
    return { status: already ? 'already' : 'counted', count, needed };
  }

  clear(): void {
    this.item = null;
    this.voters.skip.clear();
    this.voters.stop.clear();
  }
}
