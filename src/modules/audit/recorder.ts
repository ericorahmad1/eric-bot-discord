import type { AuditRepository } from './repository.js';
import { CONTENT_KEYS, type AuditData, type AuditEntry } from './types.js';

/**
 * Remembers actions the bot itself just took (a ban, kick or purge from the
 * moderation module) so the matching gateway event is not logged twice.
 */
export class RecentActions {
  private readonly until = new Map<string, number>();

  constructor(
    private readonly now: () => number,
    private readonly ttlMs = 15_000,
  ) {}

  mark(key: string): void {
    this.until.set(key, this.now() + this.ttlMs);
  }

  /** True once per mark, within the time window. */
  consume(key: string): boolean {
    const end = this.until.get(key);
    this.until.delete(key);
    return end !== undefined && end > this.now();
  }
}

/** RecentActions key for one role given to / taken from one member. */
export const roleKey = (memberId: string, roleId: string): string => `role:${memberId}:${roleId}`;

export function stripContent(entry: AuditEntry): AuditEntry {
  if (!entry.data) return entry;
  const data: AuditData = { ...entry.data };
  let removed = false;
  for (const key of CONTENT_KEYS) {
    if (key in data) {
      delete data[key];
      removed = true;
    }
  }
  return removed ? { ...entry, data: { ...data, contentHidden: true } } : entry;
}

export interface RecorderDeps {
  repository: AuditRepository;
  now: () => number;
  storeContent(guildId: string): boolean;
  /** Post to the guild's audit channel, if one is set. */
  post(entry: AuditEntry, createdAt: number): Promise<void>;
  onPostError(error: unknown, entry: AuditEntry): void;
}

/** Stores an entry (respecting the content policy) and posts it. */
export class AuditRecorder {
  readonly recent: RecentActions;

  constructor(private readonly deps: RecorderDeps) {
    this.recent = new RecentActions(deps.now);
  }

  async record(entry: AuditEntry): Promise<void> {
    const clean = this.deps.storeContent(entry.guildId) ? entry : stripContent(entry);
    const createdAt = this.deps.now();
    this.deps.repository.insert(clean, createdAt);
    await this.deps.post(clean, createdAt).catch((error: unknown) => {
      this.deps.onPostError(error, clean);
    });
  }
}
