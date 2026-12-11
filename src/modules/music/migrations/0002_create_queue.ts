import { defineMigration } from '#core';

/** The waiting tracks, so the queue survives a restart (SPEC §9, §10). */
export default defineMigration({
  version: 2,
  name: 'create_queue',
  up: `
    CREATE TABLE music_queue (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      guild_id TEXT NOT NULL,
      position INTEGER NOT NULL,
      track TEXT NOT NULL,
      requester_id TEXT NOT NULL,
      added_at INTEGER NOT NULL
    );
    CREATE INDEX idx_music_queue ON music_queue(guild_id, position);
  `,
});
