import { mkdtempSync, readdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import Database from 'better-sqlite3';
import { afterEach, describe, expect, it } from 'vitest';
import { backupDatabase, latestBackupTime } from '../backup.js';
import { openDatabase } from '../connection.js';
import { coreMigrations } from '../core-migrations.js';
import { GuildRepository } from '../guild-repository.js';
import { pendingMigrations, runMigrations, type MigrationSet } from '../migrator.js';

const framework: MigrationSet = { module: 'framework', migrations: coreMigrations };
const notes: MigrationSet = {
  module: 'notes',
  migrations: [
    {
      version: 1,
      name: 'create_notes',
      up: 'CREATE TABLE notes (id INTEGER PRIMARY KEY, text TEXT NOT NULL);',
    },
    { version: 2, name: 'add_author', up: 'ALTER TABLE notes ADD COLUMN author TEXT;' },
  ],
};

describe('migrator', () => {
  it('applies framework then module migrations once', () => {
    const db = openDatabase(':memory:');
    expect(runMigrations(db, [framework, notes]).map((m) => `${m.module}#${m.version}`)).toEqual([
      'framework#1',
      'notes#1',
      'notes#2',
    ]);
    expect(runMigrations(db, [framework, notes])).toEqual([]);
    expect(pendingMigrations(db, [framework, notes])).toEqual([]);
  });

  it('only runs what is new', () => {
    const db = openDatabase(':memory:');
    runMigrations(db, [framework, { module: 'notes', migrations: notes.migrations.slice(0, 1) }]);
    expect(runMigrations(db, [framework, notes]).map((m) => m.version)).toEqual([2]);
  });

  it('rolls back a failing migration and leaves it pending', () => {
    const db = openDatabase(':memory:');
    const broken: MigrationSet = {
      module: 'broken',
      migrations: [
        {
          version: 1,
          name: 'bad',
          up: 'CREATE TABLE ok_table (id INTEGER); SELECT * FROM missing_table;',
        },
      ],
    };
    expect(() => runMigrations(db, [framework, broken])).toThrow();
    const table = db.prepare("SELECT name FROM sqlite_master WHERE name = 'ok_table'").get();
    expect(table).toBeUndefined();
    expect(pendingMigrations(db, [framework, broken])).toHaveLength(1);
  });

  it('rejects versions that do not increase', () => {
    const db = openDatabase(':memory:');
    const bad: MigrationSet = {
      module: 'x',
      migrations: [
        { version: 2, name: 'b', up: 'SELECT 1;' },
        { version: 1, name: 'a', up: 'SELECT 1;' },
      ],
    };
    expect(() => runMigrations(db, [bad])).toThrow(/increasing/);
  });
});

describe('GuildRepository', () => {
  it('creates, updates and stores module switches', () => {
    const db = openDatabase(':memory:');
    runMigrations(db, [framework]);
    const repo = new GuildRepository(db, () => 1000);
    const created = repo.ensure('1', 'Guild', { prefix: '!' });
    expect(created).toMatchObject({
      guildId: '1',
      prefix: '!',
      prefixEnabled: true,
      adminRoleId: null,
    });

    expect(repo.update('1', { adminRoleId: '5', prefixEnabled: false })).toMatchObject({
      adminRoleId: '5',
      prefixEnabled: false,
    });
    expect(repo.ensure('1', 'Renamed', { prefix: '?' })).toMatchObject({
      guildName: 'Renamed',
      prefix: '!',
    });

    expect(repo.getModuleEnabled('1', 'music')).toBeNull();
    repo.setModuleEnabled('1', 'music', false);
    expect(repo.getModuleEnabled('1', 'music')).toBe(false);
    repo.setModuleSettings('1', 'music', { volume: 50 }, true);
    expect(repo.getModuleSettings('1', 'music')).toEqual({ volume: 50 });
    expect(repo.getModuleEnabled('1', 'music')).toBe(false);
  });
});

describe('backup (QA #10)', () => {
  const dirs: string[] = [];
  afterEach(() => {
    for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true });
  });

  it('writes a consistent copy and rotates old ones', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'bot-backup-'));
    dirs.push(dir);
    const db = openDatabase(join(dir, 'live.db'));
    runMigrations(db, [framework]);
    new GuildRepository(db).ensure('1', 'Guild', { prefix: '!' });

    const backupDir = join(dir, 'backups');
    let file = '';
    for (let i = 0; i < 4; i += 1) {
      file = await backupDatabase(db, {
        dir: backupDir,
        prefix: 'bot',
        keep: 2,
        now: new Date(Date.UTC(2026, 0, 1, i)),
      });
    }
    expect(readdirSync(backupDir)).toHaveLength(2);
    expect(latestBackupTime(backupDir, 'bot')).not.toBeNull();

    const copy = new Database(file, { readonly: true });
    expect(copy.pragma('integrity_check', { simple: true })).toBe('ok');
    expect(copy.prepare('SELECT guild_id FROM guild_configs').get()).toEqual({ guild_id: '1' });
    copy.close();
    db.close();
  });
});
