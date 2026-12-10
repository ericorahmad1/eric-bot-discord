import type { Db } from '#core';

/** All SQL of this module lives here. Other modules never read these tables. */
export class __Module__Repository {
  constructor(private readonly db: Db) {}

  addEntry(guildId: string, userId: string, createdAt: number): void {
    this.db
      .prepare(
        'INSERT INTO __module_snake___entries (guild_id, user_id, created_at) VALUES (?, ?, ?)',
      )
      .run(guildId, userId, createdAt);
  }

  countEntries(guildId: string, userId: string): number {
    const row = this.db
      .prepare<[string, string], { total: number }>(
        'SELECT count(*) AS total FROM __module_snake___entries WHERE guild_id = ? AND user_id = ?',
      )
      .get(guildId, userId);
    return row?.total ?? 0;
  }
}
