import { mkdirSync, readdirSync, rmSync, statSync } from 'node:fs';
import { join } from 'node:path';
import type { Db } from './connection.js';

export interface BackupOptions {
  dir: string;
  /** File name prefix, usually the bot id. */
  prefix: string;
  /** How many backups to keep. Older ones are deleted. */
  keep: number;
  /** Extra label in the file name, e.g. `pre-migration`. */
  label?: string;
  now?: Date;
}

function stamp(date: Date): string {
  return date.toISOString().replace(/[:.]/g, '-');
}

/** Online backup through SQLite's backup API, safe while the bot is writing. */
export async function backupDatabase(db: Db, options: BackupOptions): Promise<string> {
  mkdirSync(options.dir, { recursive: true });
  const label = options.label ? `-${options.label}` : '';
  const file = join(
    options.dir,
    `${options.prefix}${label}-${stamp(options.now ?? new Date())}.db`,
  );
  await db.backup(file);
  pruneBackups(options.dir, options.prefix, options.keep);
  return file;
}

export function pruneBackups(dir: string, prefix: string, keep: number): string[] {
  const files = readdirSync(dir)
    .filter((name) => name.startsWith(`${prefix}-`) && name.endsWith('.db'))
    .map((name) => ({ name, time: statSync(join(dir, name)).mtimeMs }))
    .sort((a, b) => b.time - a.time);
  const removed = files.slice(keep).map((file) => file.name);
  for (const name of removed) rmSync(join(dir, name));
  return removed;
}

/** Most recent backup time in ms, or `null` when there is none yet. */
export function latestBackupTime(dir: string, prefix: string): number | null {
  try {
    const times = readdirSync(dir)
      .filter((name) => name.startsWith(`${prefix}-`) && name.endsWith('.db'))
      .map((name) => statSync(join(dir, name)).mtimeMs);
    return times.length > 0 ? Math.max(...times) : null;
  } catch {
    return null;
  }
}
