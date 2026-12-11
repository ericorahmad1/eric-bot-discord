import { defineMigration } from '#core';

/** AI memory, rolling summaries and daily usage (SPEC §9). */
export default defineMigration({
  version: 1,
  name: 'create_tables',
  up: `
    CREATE TABLE ai_memories (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      guild_id TEXT NOT NULL,
      channel_id TEXT NOT NULL,
      user_id TEXT NOT NULL,
      role TEXT NOT NULL CHECK (role IN ('user', 'assistant')),
      content TEXT NOT NULL,
      token_count INTEGER,
      created_at INTEGER NOT NULL,
      expires_at INTEGER
    );
    CREATE INDEX idx_ai_mem ON ai_memories(guild_id, channel_id, created_at);
    CREATE TABLE ai_summaries (
      guild_id TEXT NOT NULL,
      channel_id TEXT NOT NULL,
      summary TEXT NOT NULL,
      updated_at INTEGER NOT NULL,
      PRIMARY KEY (guild_id, channel_id)
    );
    CREATE TABLE ai_usage (
      guild_id TEXT NOT NULL,
      user_id TEXT NOT NULL,
      day TEXT NOT NULL,
      requests INTEGER NOT NULL DEFAULT 0,
      tokens INTEGER NOT NULL DEFAULT 0,
      PRIMARY KEY (guild_id, user_id, day)
    );
  `,
});
