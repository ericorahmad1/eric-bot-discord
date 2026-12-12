import type { Db } from '#core';

export interface TempChannel {
  channelId: string;
  guildId: string;
  ownerId: string;
  createdAt: number;
}

interface Row {
  channel_id: string;
  guild_id: string;
  owner_id: string;
  created_at: number;
}

const toChannel = (row: Row): TempChannel => ({
  channelId: row.channel_id,
  guildId: row.guild_id,
  ownerId: row.owner_id,
  createdAt: row.created_at,
});

/** All SQL of tempvoice. */
export class TempVoiceRepository {
  constructor(private readonly db: Db) {}

  add(channel: TempChannel): void {
    this.db
      .prepare(
        'INSERT INTO tempvoice_channels (channel_id, guild_id, owner_id, created_at) VALUES (?, ?, ?, ?)',
      )
      .run(channel.channelId, channel.guildId, channel.ownerId, channel.createdAt);
  }

  get(channelId: string): TempChannel | null {
    const row = this.db
      .prepare<[string], Row>('SELECT * FROM tempvoice_channels WHERE channel_id = ?')
      .get(channelId);
    return row ? toChannel(row) : null;
  }

  byOwner(guildId: string, ownerId: string): TempChannel | null {
    const row = this.db
      .prepare<[string, string], Row>(
        'SELECT * FROM tempvoice_channels WHERE guild_id = ? AND owner_id = ? ORDER BY created_at LIMIT 1',
      )
      .get(guildId, ownerId);
    return row ? toChannel(row) : null;
  }

  all(): TempChannel[] {
    return this.db
      .prepare<[], Row>('SELECT * FROM tempvoice_channels ORDER BY created_at')
      .all()
      .map(toChannel);
  }

  setOwner(channelId: string, ownerId: string): void {
    this.db
      .prepare('UPDATE tempvoice_channels SET owner_id = ? WHERE channel_id = ?')
      .run(ownerId, channelId);
  }

  remove(channelId: string): boolean {
    return (
      this.db.prepare('DELETE FROM tempvoice_channels WHERE channel_id = ?').run(channelId)
        .changes > 0
    );
  }
}
