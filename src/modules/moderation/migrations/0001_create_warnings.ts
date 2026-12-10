import { defineMigration } from '#core';

export default defineMigration({
  version: 1,
  name: 'create_warnings',
  up: `
    CREATE TABLE moderation_warnings (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      guild_id TEXT NOT NULL,
      user_id TEXT NOT NULL,
      moderator_id TEXT NOT NULL,
      reason TEXT,
      created_at INTEGER NOT NULL,
      revoked_at INTEGER,
      revoked_by TEXT
    );
    CREATE INDEX idx_moderation_warnings_user
      ON moderation_warnings (guild_id, user_id, created_at);
  `,
});
