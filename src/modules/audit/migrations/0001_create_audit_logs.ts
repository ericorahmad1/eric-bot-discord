import { defineMigration } from '#core';

export default defineMigration({
  version: 1,
  name: 'create_audit_logs',
  up: `
    CREATE TABLE audit_logs (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      guild_id TEXT NOT NULL,
      event_type TEXT NOT NULL,
      actor_id TEXT,
      target_id TEXT,
      channel_id TEXT,
      metadata_json TEXT NOT NULL DEFAULT '{}',
      created_at INTEGER NOT NULL
    );
    CREATE INDEX idx_audit_logs_guild ON audit_logs (guild_id, created_at);
    CREATE INDEX idx_audit_logs_target ON audit_logs (guild_id, target_id, created_at);
    CREATE INDEX idx_audit_logs_actor ON audit_logs (guild_id, actor_id, created_at);
  `,
});
