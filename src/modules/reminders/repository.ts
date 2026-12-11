import type { Db } from '#core';

export interface Reminder {
  id: number;
  guildId: string;
  channelId: string;
  userId: string;
  content: string;
  remindAt: number;
  createdAt: number;
}

interface Row {
  id: number;
  guild_id: string;
  channel_id: string;
  user_id: string;
  content: string;
  remind_at: number;
  created_at: number;
}

const COLUMNS = 'id, guild_id, channel_id, user_id, content, remind_at, created_at';

const toReminder = (row: Row): Reminder => ({
  id: row.id,
  guildId: row.guild_id,
  channelId: row.channel_id,
  userId: row.user_id,
  content: row.content,
  remindAt: row.remind_at,
  createdAt: row.created_at,
});

/** All SQL of the reminders module. "Active" = not delivered yet. */
export class RemindersRepository {
  constructor(private readonly db: Db) {}

  add(input: Omit<Reminder, 'id'>): number {
    const result = this.db
      .prepare(
        `INSERT INTO reminders (guild_id, channel_id, user_id, content, remind_at, created_at)
         VALUES (?, ?, ?, ?, ?, ?)`,
      )
      .run(
        input.guildId,
        input.channelId,
        input.userId,
        input.content,
        input.remindAt,
        input.createdAt,
      );
    return Number(result.lastInsertRowid);
  }

  countActive(guildId: string, userId: string): number {
    return (
      this.db
        .prepare<[string, string], { total: number }>(
          `SELECT count(*) AS total FROM reminders
           WHERE guild_id = ? AND user_id = ? AND delivered_at IS NULL`,
        )
        .get(guildId, userId)?.total ?? 0
    );
  }

  /** A member's active reminders in a guild, soonest first. */
  active(guildId: string, userId: string): Reminder[] {
    return this.db
      .prepare<[string, string], Row>(
        `SELECT ${COLUMNS} FROM reminders
         WHERE guild_id = ? AND user_id = ? AND delivered_at IS NULL
         ORDER BY remind_at, id`,
      )
      .all(guildId, userId)
      .map(toReminder);
  }

  /** Deletes one of the member's own active reminders. */
  cancel(guildId: string, userId: string, id: number): boolean {
    return (
      this.db
        .prepare(
          `DELETE FROM reminders
           WHERE id = ? AND guild_id = ? AND user_id = ? AND delivered_at IS NULL`,
        )
        .run(id, guildId, userId).changes > 0
    );
  }

  /** Guilds that have reminders due at `now`. */
  dueGuilds(now: number): string[] {
    return this.db
      .prepare<[number], { guild_id: string }>(
        `SELECT DISTINCT guild_id FROM reminders WHERE delivered_at IS NULL AND remind_at <= ?`,
      )
      .all(now)
      .map((row) => row.guild_id);
  }

  due(guildId: string, now: number, limit: number): Reminder[] {
    return this.db
      .prepare<[string, number, number], Row>(
        `SELECT ${COLUMNS} FROM reminders
         WHERE guild_id = ? AND delivered_at IS NULL AND remind_at <= ?
         ORDER BY remind_at, id LIMIT ?`,
      )
      .all(guildId, now, limit)
      .map(toReminder);
  }

  markDelivered(id: number, at: number): void {
    this.db.prepare('UPDATE reminders SET delivered_at = ? WHERE id = ?').run(at, id);
  }

  /** Removes reminders delivered before `cutoff`. */
  deleteDeliveredBefore(cutoff: number): number {
    return this.db
      .prepare('DELETE FROM reminders WHERE delivered_at IS NOT NULL AND delivered_at < ?')
      .run(cutoff).changes;
  }
}
