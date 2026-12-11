import type { Resolved } from './ytdlp.js';
import type { LoopMode, QueueItem } from './track.js';

/** Why the current track stops. */
export type AdvanceReason = 'ended' | 'skipped' | 'failed';

/** The playing track and what comes after it. No I/O, so it is easy to test. */
export class TrackQueue {
  current: QueueItem | null = null;
  items: QueueItem[] = [];
  loop: LoopMode = 'off';

  /** Tracks in the queue, the playing one included. */
  get size(): number {
    return this.items.length + (this.current ? 1 : 0);
  }

  countFor(userId: string): number {
    const queued = this.items.filter((item) => item.requesterId === userId).length;
    return queued + (this.current?.requesterId === userId ? 1 : 0);
  }

  add(items: readonly QueueItem[]): void {
    this.items.push(...items);
  }

  /**
   * Moves on and returns the track to play, or null when the queue is done.
   * "Ulang lagu" replays a track that ended; a skipped or failed track is
   * never replayed, and a failed one is not put back by "ulang antrean".
   */
  advance(reason: AdvanceReason): QueueItem | null {
    const previous = this.current;
    if (previous && reason === 'ended' && this.loop === 'track') return previous;
    if (previous && reason !== 'failed' && this.loop === 'queue') this.items.push(previous);
    this.current = this.items.shift() ?? null;
    return this.current;
  }

  /** What plays after the current track ends normally (used to prepare it early). */
  peekNext(): QueueItem | null {
    if (this.loop === 'track') return this.current;
    return this.items[0] ?? (this.loop === 'queue' ? this.current : null);
  }

  /** Removes the track at a 1-based queue position (the playing one is not in the list). */
  remove(position: number): QueueItem | null {
    if (!Number.isInteger(position) || position < 1 || position > this.items.length) return null;
    return this.items.splice(position - 1, 1)[0] ?? null;
  }

  shuffle(random: () => number = Math.random): void {
    for (let i = this.items.length - 1; i > 0; i--) {
      const j = Math.floor(random() * (i + 1));
      [this.items[i], this.items[j]] = [this.items[j] as QueueItem, this.items[i] as QueueItem];
    }
  }

  clear(): void {
    this.items = [];
    this.current = null;
  }
}

export interface Limits {
  maxQueue: number;
  maxPerUser: number;
  maxTrackMs: number;
}

export interface Admission {
  accepted: QueueItem[];
  /** Live streams (not supported yet). */
  live: number;
  /** Longer than the limit. */
  tooLong: number;
  /** Left out because the queue or the member's share was full. */
  dropped: number;
  /** Which limit dropped tracks, if any. */
  limitedBy: 'queue' | 'user' | null;
}

/** Applies the music limits (SPEC §4) to tracks someone wants to add. */
export function admit(
  queue: TrackQueue,
  userId: string,
  candidates: readonly Resolved[],
  limits: Limits,
): Admission {
  const queueRoom = Math.max(0, limits.maxQueue - queue.size);
  const userRoom = Math.max(0, limits.maxPerUser - queue.countFor(userId));
  const room = Math.min(queueRoom, userRoom);
  const result: Admission = { accepted: [], live: 0, tooLong: 0, dropped: 0, limitedBy: null };
  for (const { track, stream } of candidates) {
    if (track.live) result.live += 1;
    else if (track.durationMs !== null && track.durationMs > limits.maxTrackMs) result.tooLong += 1;
    else if (result.accepted.length < room) {
      result.accepted.push({ track, requesterId: userId, stream });
    } else {
      result.dropped += 1;
      result.limitedBy = userRoom < queueRoom ? 'user' : 'queue';
    }
  }
  return result;
}
