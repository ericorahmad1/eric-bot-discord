import { defineMigration } from '#core';

export default defineMigration({
  version: 1,
  name: 'create_state',
  up: `
    CREATE TABLE music_state (
      guild_id TEXT PRIMARY KEY,
      is_247 INTEGER NOT NULL DEFAULT 0,
      home_channel_id TEXT,
      voice_channel_id TEXT,
      text_channel_id TEXT,
      volume INTEGER NOT NULL DEFAULT 80,
      loop_mode TEXT NOT NULL DEFAULT 'off' CHECK (loop_mode IN ('off', 'track', 'queue')),
      current_track TEXT,
      position_ms INTEGER NOT NULL DEFAULT 0,
      updated_at INTEGER NOT NULL
    );
  `,
});
