import type { Migration } from './migrator.js';

/** Tables owned by the framework itself. Modules may reference these with foreign keys. */
export const coreMigrations: readonly Migration[] = [
  {
    version: 1,
    name: 'guild_configs_and_modules',
    up: `
      CREATE TABLE guild_configs (
        guild_id TEXT PRIMARY KEY,
        guild_name TEXT NOT NULL,
        prefix TEXT NOT NULL DEFAULT '!',
        prefix_enabled INTEGER NOT NULL DEFAULT 1,
        admin_role_id TEXT,
        mod_role_id TEXT,
        dj_role_id TEXT,
        audit_channel_id TEXT,
        welcome_channel_id TEXT,
        ai_mode TEXT NOT NULL DEFAULT 'stateless'
          CHECK (ai_mode IN ('off', 'stateless', 'short', 'persistent')),
        timezone TEXT NOT NULL DEFAULT 'Asia/Jakarta',
        created_at INTEGER NOT NULL,
        updated_at INTEGER NOT NULL
      );

      CREATE TABLE guild_modules (
        guild_id TEXT NOT NULL REFERENCES guild_configs(guild_id) ON DELETE CASCADE,
        module TEXT NOT NULL,
        enabled INTEGER NOT NULL DEFAULT 0,
        settings_json TEXT NOT NULL DEFAULT '{}',
        PRIMARY KEY (guild_id, module)
      );
    `,
  },
];
