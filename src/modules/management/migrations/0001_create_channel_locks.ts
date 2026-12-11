import { defineMigration } from '#core';

export default defineMigration({
  version: 1,
  name: 'create_channel_locks',
  up: `
    CREATE TABLE management_channel_locks (
      guild_id TEXT NOT NULL,
      channel_id TEXT NOT NULL,
      snapshot TEXT NOT NULL,
      locked_by TEXT NOT NULL,
      reason TEXT,
      locked_at INTEGER NOT NULL,
      PRIMARY KEY (guild_id, channel_id)
    );
  `,
});
