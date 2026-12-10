import type { Db } from '#core';

export interface Warning {
  id: number;
  guildId: string;
  userId: string;
  moderatorId: string;
  reason: string | null;
  createdAt: number;
  revokedAt: number | null;
}

interface WarningRow {
  id: number;
  guild_id: string;
  user_id: string;
  moderator_id: string;
  reason: string | null;
  created_at: number;
  revoked_at: number | null;
}

const toWarning = (row: WarningRow): Warning => ({
  id: row.id,
  guildId: row.guild_id,
  userId: row.user_id,
  moderatorId: row.moderator_id,
  reason: row.reason,
  createdAt: row.created_at,
  revokedAt: row.revoked_at,
});

/** All SQL of the moderation module. */
export class ModerationRepository {
  constructor(private readonly db: Db) {}

  addWarning(input: Omit<Warning, 'id' | 'revokedAt'>): number {
    const result = this.db
      .prepare(
        `INSERT INTO moderation_warnings (guild_id, user_id, moderator_id, reason, created_at)
         VALUES (?, ?, ?, ?, ?)`,
      )
      .run(input.guildId, input.userId, input.moderatorId, input.reason, input.createdAt);
    return Number(result.lastInsertRowid);
  }

  getWarning(guildId: string, id: number): Warning | null {
    const row = this.db
      .prepare<[string, number], WarningRow>(
        'SELECT * FROM moderation_warnings WHERE guild_id = ? AND id = ?',
      )
      .get(guildId, id);
    return row ? toWarning(row) : null;
  }

  /** Newest first. */
  activeWarnings(guildId: string, userId: string, limit: number): Warning[] {
    return this.db
      .prepare<[string, string, number], WarningRow>(
        `SELECT * FROM moderation_warnings
         WHERE guild_id = ? AND user_id = ? AND revoked_at IS NULL
         ORDER BY created_at DESC, id DESC LIMIT ?`,
      )
      .all(guildId, userId, limit)
      .map(toWarning);
  }

  countActive(guildId: string, userId: string): number {
    const row = this.db
      .prepare<[string, string], { total: number }>(
        `SELECT count(*) AS total FROM moderation_warnings
         WHERE guild_id = ? AND user_id = ? AND revoked_at IS NULL`,
      )
      .get(guildId, userId);
    return row?.total ?? 0;
  }

  /** Returns false when the warning does not exist or was already revoked. */
  revokeWarning(guildId: string, id: number, by: string, at: number): boolean {
    const result = this.db
      .prepare(
        `UPDATE moderation_warnings SET revoked_at = ?, revoked_by = ?
         WHERE guild_id = ? AND id = ? AND revoked_at IS NULL`,
      )
      .run(at, by, guildId, id);
    return result.changes > 0;
  }
}
