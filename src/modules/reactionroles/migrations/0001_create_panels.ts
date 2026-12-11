import { defineMigration } from '#core';

export default defineMigration({
  version: 1,
  name: 'create_panels',
  up: `
    CREATE TABLE reactionroles_panels (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      guild_id TEXT NOT NULL,
      number INTEGER NOT NULL,
      channel_id TEXT NOT NULL,
      message_id TEXT,
      title TEXT NOT NULL,
      description TEXT,
      mode TEXT NOT NULL DEFAULT 'multi' CHECK (mode IN ('multi', 'single')),
      created_by TEXT NOT NULL,
      created_at INTEGER NOT NULL,
      UNIQUE (guild_id, number)
    );
    CREATE TABLE reactionroles_buttons (
      panel_id INTEGER NOT NULL REFERENCES reactionroles_panels(id) ON DELETE CASCADE,
      role_id TEXT NOT NULL,
      label TEXT NOT NULL,
      emoji TEXT,
      position INTEGER NOT NULL,
      PRIMARY KEY (panel_id, role_id)
    );
    CREATE INDEX idx_reactionroles_buttons_role ON reactionroles_buttons(role_id);
  `,
});
