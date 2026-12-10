import type { Db } from '#core';
import type { LockSnapshot } from './lock.js';

export interface ChannelLock {
  guildId: string;
  channelId: string;
  snapshot: LockSnapshot;
  lockedBy: string;
  reason: string | null;
  lockedAt: number;
}

interface LockRow {
  guild_id: string;
  channel_id: string;
  snapshot: string;
  locked_by: string;
  reason: string | null;
  locked_at: number;
}

/** All SQL of the management module. */
export class LockRepository {
  constructor(private readonly db: Db) {}

  get(guildId: string, channelId: string): ChannelLock | null {
    const row = this.db
      .prepare<[string, string], LockRow>(
        'SELECT * FROM management_channel_locks WHERE guild_id = ? AND channel_id = ?',
      )
      .get(guildId, channelId);
    if (!row) return null;
    return {
      guildId: row.guild_id,
      channelId: row.channel_id,
      snapshot: JSON.parse(row.snapshot) as LockSnapshot,
      lockedBy: row.locked_by,
      reason: row.reason,
      lockedAt: row.locked_at,
    };
  }

  save(lock: ChannelLock): void {
    this.db
      .prepare(
        `INSERT INTO management_channel_locks
           (guild_id, channel_id, snapshot, locked_by, reason, locked_at)
         VALUES (?, ?, ?, ?, ?, ?)`,
      )
      .run(
        lock.guildId,
        lock.channelId,
        JSON.stringify(lock.snapshot),
        lock.lockedBy,
        lock.reason,
        lock.lockedAt,
      );
  }

  delete(guildId: string, channelId: string): void {
    this.db
      .prepare('DELETE FROM management_channel_locks WHERE guild_id = ? AND channel_id = ?')
      .run(guildId, channelId);
  }
}
