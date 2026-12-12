import { defineMigration } from '#core';

/** Channels made by the hub (SPEC §9 `temp_voice_channels`, prefixed with the module name). */
export default defineMigration({
  version: 1,
  name: 'create_channels',
  up: `
    CREATE TABLE tempvoice_channels (
      channel_id TEXT PRIMARY KEY,
      guild_id TEXT NOT NULL,
      owner_id TEXT NOT NULL,
      created_at INTEGER NOT NULL
    );
    CREATE INDEX idx_tempvoice_owner ON tempvoice_channels(guild_id, owner_id);
  `,
});
