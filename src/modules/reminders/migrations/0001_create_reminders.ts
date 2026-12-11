import { defineMigration } from '#core';

/** Personal reminders (SPEC §9). */
export default defineMigration({
  version: 1,
  name: 'create_reminders',
  up: `
    CREATE TABLE reminders (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      guild_id TEXT NOT NULL,
      channel_id TEXT NOT NULL,
      user_id TEXT NOT NULL,
      content TEXT NOT NULL,
      remind_at INTEGER NOT NULL,
      delivered_at INTEGER,
      created_at INTEGER NOT NULL
    );
    CREATE INDEX idx_reminders_due ON reminders(delivered_at, remind_at);
    CREATE INDEX idx_reminders_user ON reminders(guild_id, user_id);
  `,
});
