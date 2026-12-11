import { defineMigration } from '#core';

/**
 * Voice sessions (SPEC §9 `voice_sessions`, prefixed with the module name)
 * and the last time this process was seen alive, used to close sessions
 * that were open when the bot went down.
 */
export default defineMigration({
  version: 1,
  name: 'create_sessions',
  up: `
    CREATE TABLE voicetracker_sessions (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      guild_id TEXT NOT NULL,
      user_id TEXT NOT NULL,
      channel_id TEXT NOT NULL,
      joined_at INTEGER NOT NULL,
      left_at INTEGER
    );
    CREATE INDEX idx_voicetracker_user ON voicetracker_sessions(guild_id, user_id, joined_at);
    CREATE INDEX idx_voicetracker_open ON voicetracker_sessions(left_at);
    CREATE TABLE voicetracker_heartbeat (
      id INTEGER PRIMARY KEY CHECK (id = 1),
      at INTEGER NOT NULL
    );
  `,
});
