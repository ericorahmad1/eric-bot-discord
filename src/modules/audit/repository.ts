import type { Db } from '#core';
import type { AuditData, AuditEntry, AuditType, StoredAuditEntry } from './types.js';

interface Row {
  id: number;
  guild_id: string;
  event_type: string;
  actor_id: string | null;
  target_id: string | null;
  channel_id: string | null;
  metadata_json: string;
  created_at: number;
}

const toEntry = (row: Row): StoredAuditEntry => ({
  id: row.id,
  guildId: row.guild_id,
  type: row.event_type as AuditType,
  actorId: row.actor_id,
  targetId: row.target_id,
  channelId: row.channel_id,
  data: JSON.parse(row.metadata_json) as AuditData,
  createdAt: row.created_at,
});

/** All SQL of the audit module. */
export class AuditRepository {
  constructor(private readonly db: Db) {}

  insert(entry: AuditEntry, createdAt: number): number {
    const result = this.db
      .prepare(
        `INSERT INTO audit_logs
           (guild_id, event_type, actor_id, target_id, channel_id, metadata_json, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?)`,
      )
      .run(
        entry.guildId,
        entry.type,
        entry.actorId ?? null,
        entry.targetId ?? null,
        entry.channelId ?? null,
        JSON.stringify(entry.data ?? {}),
        createdAt,
      );
    return Number(result.lastInsertRowid);
  }

  /** Entries where the user acted or was acted on, newest first. */
  forUser(guildId: string, userId: string, limit: number): StoredAuditEntry[] {
    return this.db
      .prepare<[string, string, string, number], Row>(
        `SELECT * FROM audit_logs
         WHERE guild_id = ? AND (target_id = ? OR actor_id = ?)
         ORDER BY created_at DESC, id DESC LIMIT ?`,
      )
      .all(guildId, userId, userId, limit)
      .map(toEntry);
  }

  deleteOlderThan(cutoff: number): number {
    return this.db.prepare('DELETE FROM audit_logs WHERE created_at < ?').run(cutoff).changes;
  }
}
