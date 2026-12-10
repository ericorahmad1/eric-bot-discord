import { defineMigration } from '#core';

export default defineMigration({
  version: 1,
  name: 'create_entries',
  up: `
    CREATE TABLE __module_snake___entries (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      guild_id TEXT NOT NULL,
      user_id TEXT NOT NULL,
      created_at INTEGER NOT NULL
    );
    CREATE INDEX idx___module_snake___entries_guild ON __module_snake___entries (guild_id);
  `,
});
