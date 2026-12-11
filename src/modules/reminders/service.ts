import type { Reminder, RemindersRepository } from './repository.js';
import { parseWhen } from './when.js';

/** Active reminders a member may have per server. */
export const MAX_ACTIVE = 25;
export const MAX_CONTENT = 1000;
/** A reminder sent this late gets a note that the bot was away. */
export const LATE_AFTER_MS = 2 * 60_000;
/** Delivered reminders are kept this long, then deleted. */
export const KEEP_DELIVERED_MS = 7 * 86_400_000;

export type CreateError = 'format' | 'past' | 'too-soon' | 'too-far' | 'too-many' | 'empty';

export type CreateResult = { ok: true; reminder: Reminder } | { ok: false; error: CreateError };

export interface CreateInput {
  guildId: string;
  channelId: string;
  userId: string;
  when: string;
  content: string;
  timeZone: string;
}

/** Business logic of reminders; no discord.js here. */
export class RemindersService {
  constructor(
    readonly repo: RemindersRepository,
    private readonly now: () => number = Date.now,
  ) {}

  create(input: CreateInput): CreateResult {
    const content = input.content.trim().slice(0, MAX_CONTENT);
    if (content.length === 0) return { ok: false, error: 'empty' };
    const now = this.now();
    const when = parseWhen(input.when, now, input.timeZone);
    if (!when.ok) return { ok: false, error: when.reason };
    if (this.repo.countActive(input.guildId, input.userId) >= MAX_ACTIVE)
      return { ok: false, error: 'too-many' };
    const reminder = {
      guildId: input.guildId,
      channelId: input.channelId,
      userId: input.userId,
      content,
      remindAt: when.at,
      createdAt: now,
    };
    return { ok: true, reminder: { id: this.repo.add(reminder), ...reminder } };
  }

  list(guildId: string, userId: string): Reminder[] {
    return this.repo.active(guildId, userId);
  }

  cancel(guildId: string, userId: string, id: number): boolean {
    return this.repo.cancel(guildId, userId, id);
  }

  /** How late a reminder is at delivery time, or 0 when on time. */
  lateBy(reminder: Reminder): number {
    const late = this.now() - reminder.remindAt;
    return late > LATE_AFTER_MS ? late : 0;
  }

  cleanup(): number {
    return this.repo.deleteDeliveredBefore(this.now() - KEEP_DELIVERED_MS);
  }
}
