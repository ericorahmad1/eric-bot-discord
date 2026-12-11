import type { Session, VoiceTrackerRepository } from './repository.js';

const DAY_MS = 86_400_000;
/** Sessions are kept this long (SPEC rev 5.18). */
export const RETENTION_DAYS = 180;
export const RECENT_LIMIT = 5;

/** Someone in a voice channel right now. */
export interface Presence {
  userId: string;
  channelId: string;
}

export interface VoiceStats {
  today: number;
  week: number;
  month: number;
  total: number;
  sessionsThisMonth: number;
  topChannel: { channelId: string; total: number } | null;
  current: { channelId: string; since: number } | null;
  recent: Session[];
}

/** Midnight of `now`'s day in a time zone. */
export function startOfDay(now: number, timeZone: string): number {
  let zone = timeZone;
  try {
    new Intl.DateTimeFormat('en-US', { timeZone: zone });
  } catch {
    zone = 'Asia/Jakarta';
  }
  const format = new Intl.DateTimeFormat('en-US', {
    timeZone: zone,
    hourCycle: 'h23',
    year: 'numeric',
    month: 'numeric',
    day: 'numeric',
    hour: 'numeric',
    minute: 'numeric',
    second: 'numeric',
  });
  const wall = (instant: number) => {
    const v: Record<string, number> = {};
    for (const part of format.formatToParts(instant))
      if (part.type !== 'literal') v[part.type] = Number(part.value);
    return v as Record<'year' | 'month' | 'day' | 'hour' | 'minute' | 'second', number>;
  };
  const today = wall(now);
  const midnightUtc = Date.UTC(today.year, today.month - 1, today.day);
  const offsetAt = (instant: number) => {
    const p = wall(instant);
    return (
      Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second) -
      Math.floor(instant / 1000) * 1000
    );
  };
  const guess = midnightUtc - offsetAt(midnightUtc);
  return midnightUtc - offsetAt(guess);
}

/** Business logic of voicetracker; no discord.js here. */
export class VoiceTrackerService {
  constructor(
    readonly repo: VoiceTrackerRepository,
    private readonly now: () => number = Date.now,
  ) {}

  joined(guildId: string, userId: string, channelId: string): void {
    const at = this.now();
    this.repo.closeOpen(guildId, userId, at);
    this.repo.open(guildId, userId, channelId, at);
  }

  left(guildId: string, userId: string): void {
    this.repo.closeOpen(guildId, userId, this.now());
  }

  /**
   * Makes the open sessions match who is in voice right now. A session whose
   * member is gone or in another channel ends at `closeAt` (the last time
   * the bot was alive, after a restart); members without one get a new one.
   */
  reconcile(
    guildId: string,
    present: readonly Presence[],
    closeAt: number = this.now(),
  ): { opened: number; closed: number } {
    const now = this.now();
    const here = new Map(present.map((p) => [p.userId, p.channelId]));
    const kept = new Set<string>();
    let closed = 0;
    for (const session of this.repo.openSessions(guildId)) {
      if (here.get(session.userId) === session.channelId && !kept.has(session.userId)) {
        kept.add(session.userId);
        continue;
      }
      this.repo.closeById(session.id, Math.min(closeAt, now));
      closed++;
    }
    let opened = 0;
    for (const [userId, channelId] of here) {
      if (kept.has(userId)) continue;
      this.repo.open(guildId, userId, channelId, now);
      opened++;
    }
    return { opened, closed };
  }

  /** Ends every open session in a guild (module switched off). */
  stop(guildId: string): number {
    return this.repo.closeGuild(guildId, this.now());
  }

  beat(): void {
    this.repo.saveHeartbeat(this.now());
  }

  lastBeat(): number | null {
    return this.repo.heartbeat();
  }

  stats(guildId: string, userId: string, timeZone: string): VoiceStats {
    const now = this.now();
    const total = (from: number) => this.repo.totalBetween(guildId, userId, from, now);
    const monthStart = now - 30 * DAY_MS;
    const recent = this.repo.recent(guildId, userId, RECENT_LIMIT);
    const open = recent.find((s) => s.leftAt === null);
    return {
      today: total(startOfDay(now, timeZone)),
      week: total(now - 7 * DAY_MS),
      month: total(monthStart),
      total: total(now - RETENTION_DAYS * DAY_MS),
      sessionsThisMonth: this.repo.countSince(guildId, userId, monthStart),
      topChannel: this.repo.topChannel(guildId, userId, monthStart, now),
      current: open ? { channelId: open.channelId, since: open.joinedAt } : null,
      recent,
    };
  }

  cleanup(): number {
    return this.repo.deleteEndedBefore(this.now() - RETENTION_DAYS * DAY_MS);
  }
}
