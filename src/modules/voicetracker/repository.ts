import type { Db } from '#core';

export interface Session {
  id: number;
  userId: string;
  channelId: string;
  joinedAt: number;
  leftAt: number | null;
}

interface Row {
  id: number;
  user_id: string;
  channel_id: string;
  joined_at: number;
  left_at: number | null;
}

const toSession = (row: Row): Session => ({
  id: row.id,
  userId: row.user_id,
  channelId: row.channel_id,
  joinedAt: row.joined_at,
  leftAt: row.left_at,
});

const COLUMNS = 'id, user_id, channel_id, joined_at, left_at';

/**
 * All SQL of voicetracker. An open session has `left_at` NULL. Time inside a
 * range [from, to] is the overlap of each session with it, so a session that
 * started yesterday counts only its part after midnight in "today".
 */
export class VoiceTrackerRepository {
  constructor(private readonly db: Db) {}

  open(guildId: string, userId: string, channelId: string, at: number): void {
    this.db
      .prepare(
        'INSERT INTO voicetracker_sessions (guild_id, user_id, channel_id, joined_at) VALUES (?, ?, ?, ?)',
      )
      .run(guildId, userId, channelId, at);
  }

  /** Closes the member's open sessions; never before they started. */
  closeOpen(guildId: string, userId: string, at: number): number {
    return this.db
      .prepare(
        `UPDATE voicetracker_sessions SET left_at = MAX(joined_at, ?)
         WHERE guild_id = ? AND user_id = ? AND left_at IS NULL`,
      )
      .run(at, guildId, userId).changes;
  }

  closeById(id: number, at: number): void {
    this.db
      .prepare(
        'UPDATE voicetracker_sessions SET left_at = MAX(joined_at, ?) WHERE id = ? AND left_at IS NULL',
      )
      .run(at, id);
  }

  closeGuild(guildId: string, at: number): number {
    return this.db
      .prepare(
        `UPDATE voicetracker_sessions SET left_at = MAX(joined_at, ?)
         WHERE guild_id = ? AND left_at IS NULL`,
      )
      .run(at, guildId).changes;
  }

  openSessions(guildId: string): Session[] {
    return this.db
      .prepare<[string], Row>(
        `SELECT ${COLUMNS} FROM voicetracker_sessions
         WHERE guild_id = ? AND left_at IS NULL ORDER BY joined_at`,
      )
      .all(guildId)
      .map(toSession);
  }

  /** Guilds with at least one open session. */
  openGuilds(): string[] {
    return this.db
      .prepare<[], { guild_id: string }>(
        'SELECT DISTINCT guild_id FROM voicetracker_sessions WHERE left_at IS NULL',
      )
      .all()
      .map((row) => row.guild_id);
  }

  /** Milliseconds spent in voice between `from` and `to`. */
  totalBetween(guildId: string, userId: string, from: number, to: number): number {
    return (
      this.db
        .prepare<
          [number, number, number, string, string, number, number, number],
          { total: number }
        >(
          `SELECT COALESCE(SUM(MIN(COALESCE(left_at, ?), ?) - MAX(joined_at, ?)), 0) AS total
           FROM voicetracker_sessions
           WHERE guild_id = ? AND user_id = ? AND COALESCE(left_at, ?) > ? AND joined_at < ?`,
        )
        .get(to, to, from, guildId, userId, to, from, to)?.total ?? 0
    );
  }

  /** The channel with the most time between `from` and `to`. */
  topChannel(
    guildId: string,
    userId: string,
    from: number,
    to: number,
  ): { channelId: string; total: number } | null {
    const row = this.db
      .prepare<
        [number, number, number, string, string, number, number, number],
        { channel_id: string; total: number }
      >(
        `SELECT channel_id, SUM(MIN(COALESCE(left_at, ?), ?) - MAX(joined_at, ?)) AS total
         FROM voicetracker_sessions
         WHERE guild_id = ? AND user_id = ? AND COALESCE(left_at, ?) > ? AND joined_at < ?
         GROUP BY channel_id ORDER BY total DESC LIMIT 1`,
      )
      .get(to, to, from, guildId, userId, to, from, to);
    return row && row.total > 0 ? { channelId: row.channel_id, total: row.total } : null;
  }

  countSince(guildId: string, userId: string, from: number): number {
    return (
      this.db
        .prepare<[string, string, number], { total: number }>(
          `SELECT count(*) AS total FROM voicetracker_sessions
           WHERE guild_id = ? AND user_id = ? AND joined_at >= ?`,
        )
        .get(guildId, userId, from)?.total ?? 0
    );
  }

  /** Latest sessions first, open ones included. */
  recent(guildId: string, userId: string, limit: number): Session[] {
    return this.db
      .prepare<[string, string, number], Row>(
        `SELECT ${COLUMNS} FROM voicetracker_sessions
         WHERE guild_id = ? AND user_id = ? ORDER BY joined_at DESC, id DESC LIMIT ?`,
      )
      .all(guildId, userId, limit)
      .map(toSession);
  }

  heartbeat(): number | null {
    return (
      this.db
        .prepare<[], { at: number }>('SELECT at FROM voicetracker_heartbeat WHERE id = 1')
        .get()?.at ?? null
    );
  }

  saveHeartbeat(at: number): void {
    this.db
      .prepare(
        'INSERT INTO voicetracker_heartbeat (id, at) VALUES (1, ?) ON CONFLICT(id) DO UPDATE SET at = excluded.at',
      )
      .run(at);
  }

  /** Deletes closed sessions that ended before `cutoff`. */
  deleteEndedBefore(cutoff: number): number {
    return this.db
      .prepare('DELETE FROM voicetracker_sessions WHERE left_at IS NOT NULL AND left_at < ?')
      .run(cutoff).changes;
  }
}
