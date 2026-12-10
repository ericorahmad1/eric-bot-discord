import type { Db } from './connection.js';

export type AiMode = 'off' | 'stateless' | 'short' | 'persistent';

export interface GuildConfig {
  guildId: string;
  guildName: string;
  prefix: string;
  prefixEnabled: boolean;
  adminRoleId: string | null;
  modRoleId: string | null;
  djRoleId: string | null;
  auditChannelId: string | null;
  welcomeChannelId: string | null;
  aiMode: AiMode;
  timezone: string;
}

interface GuildConfigRow {
  guild_id: string;
  guild_name: string;
  prefix: string;
  prefix_enabled: number;
  admin_role_id: string | null;
  mod_role_id: string | null;
  dj_role_id: string | null;
  audit_channel_id: string | null;
  welcome_channel_id: string | null;
  ai_mode: AiMode;
  timezone: string;
}

/** Columns a guild admin may change. Keys map 1:1 to `GuildConfig`. */
export type GuildConfigPatch = Partial<
  Pick<
    GuildConfig,
    | 'prefix'
    | 'prefixEnabled'
    | 'adminRoleId'
    | 'modRoleId'
    | 'djRoleId'
    | 'auditChannelId'
    | 'welcomeChannelId'
    | 'aiMode'
    | 'timezone'
  >
>;

const COLUMN: Record<keyof GuildConfigPatch, string> = {
  prefix: 'prefix',
  prefixEnabled: 'prefix_enabled',
  adminRoleId: 'admin_role_id',
  modRoleId: 'mod_role_id',
  djRoleId: 'dj_role_id',
  auditChannelId: 'audit_channel_id',
  welcomeChannelId: 'welcome_channel_id',
  aiMode: 'ai_mode',
  timezone: 'timezone',
};

function toConfig(row: GuildConfigRow): GuildConfig {
  return {
    guildId: row.guild_id,
    guildName: row.guild_name,
    prefix: row.prefix,
    prefixEnabled: row.prefix_enabled === 1,
    adminRoleId: row.admin_role_id,
    modRoleId: row.mod_role_id,
    djRoleId: row.dj_role_id,
    auditChannelId: row.audit_channel_id,
    welcomeChannelId: row.welcome_channel_id,
    aiMode: row.ai_mode,
    timezone: row.timezone,
  };
}

/** Per-guild configuration and module switches (framework tables). */
export class GuildRepository {
  constructor(
    private readonly db: Db,
    private readonly now: () => number = Date.now,
  ) {}

  /** Creates the guild row if missing and keeps the stored name current. */
  ensure(guildId: string, guildName: string, defaults: { prefix: string }): GuildConfig {
    const timestamp = this.now();
    this.db
      .prepare(
        `INSERT INTO guild_configs (guild_id, guild_name, prefix, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?)
         ON CONFLICT (guild_id) DO UPDATE SET guild_name = excluded.guild_name
         WHERE guild_configs.guild_name <> excluded.guild_name`,
      )
      .run(guildId, guildName, defaults.prefix, timestamp, timestamp);
    const config = this.get(guildId);
    if (!config) throw new Error(`Guild config for ${guildId} could not be created`);
    return config;
  }

  get(guildId: string): GuildConfig | null {
    const row = this.db
      .prepare<[string], GuildConfigRow>('SELECT * FROM guild_configs WHERE guild_id = ?')
      .get(guildId);
    return row ? toConfig(row) : null;
  }

  update(guildId: string, patch: GuildConfigPatch): GuildConfig {
    const entries = Object.entries(patch).filter(([, value]) => value !== undefined) as [
      keyof GuildConfigPatch,
      GuildConfigPatch[keyof GuildConfigPatch],
    ][];
    if (entries.length > 0) {
      const assignments = entries.map(([key]) => `${COLUMN[key]} = ?`).join(', ');
      const values = entries.map(([, value]) =>
        typeof value === 'boolean' ? Number(value) : value,
      );
      this.db
        .prepare(`UPDATE guild_configs SET ${assignments}, updated_at = ? WHERE guild_id = ?`)
        .run(...values, this.now(), guildId);
    }
    const config = this.get(guildId);
    if (!config) throw new Error(`Unknown guild ${guildId}`);
    return config;
  }

  /** Stored module switch, or `null` when the guild never changed it. */
  getModuleEnabled(guildId: string, module: string): boolean | null {
    const row = this.db
      .prepare<[string, string], { enabled: number }>(
        'SELECT enabled FROM guild_modules WHERE guild_id = ? AND module = ?',
      )
      .get(guildId, module);
    return row ? row.enabled === 1 : null;
  }

  setModuleEnabled(guildId: string, module: string, enabled: boolean): void {
    this.db
      .prepare(
        `INSERT INTO guild_modules (guild_id, module, enabled) VALUES (?, ?, ?)
         ON CONFLICT (guild_id, module) DO UPDATE SET enabled = excluded.enabled`,
      )
      .run(guildId, module, Number(enabled));
  }

  getModuleSettings(guildId: string, module: string): unknown {
    const row = this.db
      .prepare<[string, string], { settings_json: string }>(
        'SELECT settings_json FROM guild_modules WHERE guild_id = ? AND module = ?',
      )
      .get(guildId, module);
    return row ? (JSON.parse(row.settings_json) as unknown) : {};
  }

  setModuleSettings(
    guildId: string,
    module: string,
    settings: unknown,
    enabledDefault: boolean,
  ): void {
    this.db
      .prepare(
        `INSERT INTO guild_modules (guild_id, module, enabled, settings_json) VALUES (?, ?, ?, ?)
         ON CONFLICT (guild_id, module) DO UPDATE SET settings_json = excluded.settings_json`,
      )
      .run(guildId, module, Number(enabledDefault), JSON.stringify(settings));
  }
}
