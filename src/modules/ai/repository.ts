import type { Db } from '#core';
import type { LlmMessage } from './provider.js';

export interface StoredTurn extends LlmMessage {
  id: number;
  userId: string;
  createdAt: number;
}

interface TurnRow {
  id: number;
  user_id: string;
  role: 'user' | 'assistant';
  content: string;
  created_at: number;
}

/** Storage for AI memory, rolling summaries and daily usage (tables `ai_*`). */
export class AiRepository {
  constructor(private readonly db: Db) {}

  /** The channel's remembered turns, oldest first; `limit` keeps the newest ones. */
  turns(guildId: string, channelId: string, now: number, limit: number): StoredTurn[] {
    const rows = this.db
      .prepare<[string, string, number, number], TurnRow>(
        `SELECT id, user_id, role, content, created_at FROM ai_memories
         WHERE guild_id = ? AND channel_id = ? AND (expires_at IS NULL OR expires_at > ?)
         ORDER BY id DESC LIMIT ?`,
      )
      .all(guildId, channelId, now, limit);
    return rows.reverse().map((row) => ({
      id: row.id,
      userId: row.user_id,
      role: row.role,
      content: row.content,
      createdAt: row.created_at,
    }));
  }

  countTurns(guildId: string, channelId: string, now: number): number {
    const row = this.db
      .prepare<[string, string, number], { n: number }>(
        `SELECT COUNT(*) AS n FROM ai_memories
         WHERE guild_id = ? AND channel_id = ? AND (expires_at IS NULL OR expires_at > ?)`,
      )
      .get(guildId, channelId, now);
    return row?.n ?? 0;
  }

  /** Saves a question and its answer together. */
  addExchange(
    guildId: string,
    channelId: string,
    userId: string,
    turns: { question: string; answer: string; tokens: number },
    now: number,
    expiresAt: number | null,
  ): void {
    const insert = this.db.prepare(
      `INSERT INTO ai_memories (guild_id, channel_id, user_id, role, content, token_count, created_at, expires_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
    );
    this.db.transaction(() => {
      insert.run(guildId, channelId, userId, 'user', turns.question, null, now, expiresAt);
      insert.run(
        guildId,
        channelId,
        userId,
        'assistant',
        turns.answer,
        turns.tokens,
        now,
        expiresAt,
      );
    })();
  }

  /** Deletes turns up to and including `lastId`. */
  deleteTurnsThrough(guildId: string, channelId: string, lastId: number): void {
    this.db
      .prepare('DELETE FROM ai_memories WHERE guild_id = ? AND channel_id = ? AND id <= ?')
      .run(guildId, channelId, lastId);
  }

  summary(guildId: string, channelId: string): string | null {
    const row = this.db
      .prepare<[string, string], { summary: string }>(
        'SELECT summary FROM ai_summaries WHERE guild_id = ? AND channel_id = ?',
      )
      .get(guildId, channelId);
    return row?.summary ?? null;
  }

  /** Replaces the summary and removes the turns it now covers, in one step. */
  saveSummary(
    guildId: string,
    channelId: string,
    summary: string,
    coveredThroughId: number,
    now: number,
  ): void {
    this.db.transaction(() => {
      this.db
        .prepare(
          `INSERT INTO ai_summaries (guild_id, channel_id, summary, updated_at) VALUES (?, ?, ?, ?)
           ON CONFLICT (guild_id, channel_id) DO UPDATE SET summary = excluded.summary, updated_at = excluded.updated_at`,
        )
        .run(guildId, channelId, summary, now);
      this.deleteTurnsThrough(guildId, channelId, coveredThroughId);
    })();
  }

  /** Mode change: every channel's turns and summaries in the guild. Returns rows removed. */
  forgetGuild(guildId: string): number {
    return this.db.transaction(() => {
      const turns = this.db
        .prepare('DELETE FROM ai_memories WHERE guild_id = ?')
        .run(guildId).changes;
      const summaries = this.db
        .prepare('DELETE FROM ai_summaries WHERE guild_id = ?')
        .run(guildId).changes;
      return turns + summaries;
    })();
  }

  /** /forget: the channel's turns and summary. Returns how many turns were removed. */
  forget(guildId: string, channelId: string): number {
    return this.db.transaction(() => {
      const removed = this.db
        .prepare('DELETE FROM ai_memories WHERE guild_id = ? AND channel_id = ?')
        .run(guildId, channelId).changes;
      const summary = this.db
        .prepare('DELETE FROM ai_summaries WHERE guild_id = ? AND channel_id = ?')
        .run(guildId, channelId).changes;
      return removed + summary;
    })();
  }

  usage(guildId: string, userId: string, day: string): { user: number; guild: number } {
    const row = this.db
      .prepare<
        [string, string, string, string, string],
        { user: number | null; guild: number | null }
      >(
        `SELECT
           (SELECT requests FROM ai_usage WHERE guild_id = ? AND user_id = ? AND day = ?) AS user,
           (SELECT SUM(requests) FROM ai_usage WHERE guild_id = ? AND day = ?) AS guild`,
      )
      .get(guildId, userId, day, guildId, day);
    return { user: row?.user ?? 0, guild: row?.guild ?? 0 };
  }

  addUsage(guildId: string, userId: string, day: string, tokens: number): void {
    this.db
      .prepare(
        `INSERT INTO ai_usage (guild_id, user_id, day, requests, tokens) VALUES (?, ?, ?, 1, ?)
         ON CONFLICT (guild_id, user_id, day) DO UPDATE SET
           requests = requests + 1, tokens = tokens + excluded.tokens`,
      )
      .run(guildId, userId, day, tokens);
  }

  /** Guilds that have AI rows, for the cleanup job. */
  guildIds(): string[] {
    return this.db
      .prepare<[], { guild_id: string }>(
        `SELECT guild_id FROM ai_memories UNION SELECT guild_id FROM ai_summaries
         UNION SELECT guild_id FROM ai_usage`,
      )
      .all()
      .map((row) => row.guild_id);
  }

  /** Removes expired turns, summaries not updated since `summaryBefore`, and old usage. */
  cleanup(guildId: string, now: number, summaryBefore: number, usageBeforeDay: string): number {
    return this.db.transaction(() => {
      let removed = this.db
        .prepare(
          'DELETE FROM ai_memories WHERE guild_id = ? AND expires_at IS NOT NULL AND expires_at <= ?',
        )
        .run(guildId, now).changes;
      removed += this.db
        .prepare('DELETE FROM ai_summaries WHERE guild_id = ? AND updated_at < ?')
        .run(guildId, summaryBefore).changes;
      removed += this.db
        .prepare('DELETE FROM ai_usage WHERE guild_id = ? AND day < ?')
        .run(guildId, usageBeforeDay).changes;
      return removed;
    })();
  }
}
