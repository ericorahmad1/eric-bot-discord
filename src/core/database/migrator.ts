import type { Db } from './connection.js';

/**
 * One forward-only schema change. Files live in `<module>/migrations/NNNN_name.ts`
 * and export a `Migration` as default. A merged migration is never edited:
 * change the schema with a new file instead.
 */
export interface Migration {
  version: number;
  name: string;
  up: string;
}

export interface MigrationSet {
  module: string;
  migrations: readonly Migration[];
}

export interface AppliedMigration {
  module: string;
  version: number;
  name: string;
}

const BOOTSTRAP = `
CREATE TABLE IF NOT EXISTS schema_migrations (
  module TEXT NOT NULL,
  version INTEGER NOT NULL,
  name TEXT NOT NULL,
  applied_at INTEGER NOT NULL,
  PRIMARY KEY (module, version)
);`;

function validate(set: MigrationSet): void {
  let previous = 0;
  for (const migration of set.migrations) {
    if (!Number.isInteger(migration.version) || migration.version <= previous) {
      throw new Error(
        `Migrations of module "${set.module}" must have increasing integer versions (got ${migration.version} after ${previous}).`,
      );
    }
    previous = migration.version;
  }
}

/** Returns the migrations that have not been applied yet, in run order. */
export function pendingMigrations(db: Db, sets: readonly MigrationSet[]): AppliedMigration[] {
  db.exec(BOOTSTRAP);
  const applied = db.prepare<[string], { version: number }>(
    'SELECT version FROM schema_migrations WHERE module = ?',
  );
  const pending: AppliedMigration[] = [];
  for (const set of sets) {
    validate(set);
    const done = new Set(applied.all(set.module).map((row) => row.version));
    for (const migration of set.migrations) {
      if (!done.has(migration.version)) {
        pending.push({ module: set.module, version: migration.version, name: migration.name });
      }
    }
  }
  return pending;
}

/**
 * Applies pending migrations, one transaction per migration, in the order the
 * sets are given (framework first, then modules in registration order).
 */
export function runMigrations(
  db: Db,
  sets: readonly MigrationSet[],
  now = Date.now,
): AppliedMigration[] {
  const pending = pendingMigrations(db, sets);
  const record = db.prepare(
    'INSERT INTO schema_migrations (module, version, name, applied_at) VALUES (?, ?, ?, ?)',
  );
  for (const item of pending) {
    const set = sets.find((candidate) => candidate.module === item.module);
    const migration = set?.migrations.find((candidate) => candidate.version === item.version);
    if (!migration) continue;
    db.transaction(() => {
      db.exec(migration.up);
      record.run(item.module, item.version, item.name, now());
    })();
  }
  return pending;
}
