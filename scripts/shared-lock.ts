/**
 * Keeps the shared code identical across bot repositories (SPEC §17.5).
 *
 *   pnpm shared:check                 fails when shared code changed without a version bump
 *   pnpm shared:bump <patch|minor|major>   records a new version and hash
 *
 * shared.lock lists which paths are shared and which modules are bot-only.
 */
import { createHash } from 'node:crypto';
import { existsSync, readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { dirname, join, relative, resolve, sep } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

export interface SharedLock {
  version: string;
  hash: string;
  /** Files and folders that must be identical in every bot repository. */
  shared: string[];
  /** Module folders under src/modules that belong to this bot only. */
  botOnlyModules: string[];
}

export const LOCK_FILE = 'shared.lock';

export const DEFAULT_LOCK: SharedLock = {
  version: '0.0.0',
  hash: '',
  shared: [
    'src/core',
    'src/modules',
    'templates',
    'eslint',
    'scripts/new-module.ts',
    'scripts/shared-lock.ts',
    'scripts/sync-shared.ts',
  ],
  botOnlyModules: [],
};

/** The repository's shared.lock, or `null` when it has none yet. */
export function readLock(root: string): SharedLock | null {
  const path = join(root, LOCK_FILE);
  if (!existsSync(path)) return null;
  return JSON.parse(readFileSync(path, 'utf8')) as SharedLock;
}

export function writeLock(root: string, lock: SharedLock): void {
  writeFileSync(join(root, LOCK_FILE), `${JSON.stringify(lock, null, 2)}\n`);
}

function listFiles(path: string): string[] {
  if (!existsSync(path)) return [];
  if (statSync(path).isFile()) return [path];
  return readdirSync(path).flatMap((entry) => listFiles(join(path, entry)));
}

/**
 * Shared files under `root`, as sorted `/`-separated relative paths. Modules
 * named in `botOnlyModules` are left out.
 */
export function sharedFiles(
  root: string,
  shared: readonly string[],
  botOnlyModules: readonly string[],
): string[] {
  const excluded = botOnlyModules.map((name) => join(root, 'src', 'modules', name) + sep);
  return shared
    .flatMap((path) => listFiles(join(root, path)))
    .filter((file) => !excluded.some((prefix) => file.startsWith(prefix)))
    .map((file) => relative(root, file).split(sep).join('/'))
    .sort();
}

/** Reads a text file with line endings normalised, so Windows checkouts match Linux CI. */
export function readNormalised(path: string): string {
  return readFileSync(path, 'utf8').replaceAll('\r\n', '\n');
}

export function computeHash(root: string, lock: SharedLock): { hash: string; files: number } {
  const files = sharedFiles(root, lock.shared, lock.botOnlyModules);
  const hash = createHash('sha256');
  for (const file of files) hash.update(`${file}\0${readNormalised(join(root, file))}\0`);
  return { hash: hash.digest('hex'), files: files.length };
}

/** Compares `major.minor.patch` versions: negative when `a` is older than `b`. */
export function compareVersions(a: string, b: string): number {
  const pa = a.split('.').map(Number);
  const pb = b.split('.').map(Number);
  for (let i = 0; i < 3; i++) {
    const diff = (pa[i] ?? 0) - (pb[i] ?? 0);
    if (diff !== 0) return diff;
  }
  return 0;
}

function bump(version: string, part: string): string {
  const [major = 0, minor = 0, patch = 0] = version.split('.').map(Number);
  if (part === 'major') return `${major + 1}.0.0`;
  if (part === 'minor') return `${major}.${minor + 1}.0`;
  if (part === 'patch') return `${major}.${minor}.${patch + 1}`;
  console.error('Usage: pnpm shared:bump <patch|minor|major>');
  process.exit(1);
}

function main(): void {
  const root = join(dirname(fileURLToPath(import.meta.url)), '..');
  const [command, part] = process.argv.slice(2);
  const existing = readLock(root);
  const lock = existing ?? { ...DEFAULT_LOCK };
  const current = computeHash(root, lock);

  if (command === 'check') {
    if (!existing) {
      console.error('✖ shared.lock is missing. Run: pnpm shared:bump minor');
      process.exit(1);
    }
    if (current.hash !== lock.hash) {
      console.error(
        `✖ Shared code changed but shared.lock still says v${lock.version}.\n` +
          '  Run "pnpm shared:bump patch" (fix) or "pnpm shared:bump minor" (feature), add a "Shared" entry to\n' +
          '  CHANGELOG.md, and sync the other bot repository afterwards (SPEC §17.5).',
      );
      process.exit(1);
    }
    console.log(`✔ shared code v${lock.version} (${current.files} files) matches shared.lock`);
  } else if (command === 'bump') {
    if (current.hash === lock.hash) {
      console.log(`Shared code unchanged; staying at v${lock.version}.`);
      process.exit(0);
    }
    const next: SharedLock = {
      ...lock,
      version: bump(lock.version, part ?? ''),
      hash: current.hash,
    };
    writeLock(root, next);
    console.log(`✔ shared.lock → v${next.version} (${current.files} files)`);
  } else {
    console.error('Usage: shared-lock.ts <check|bump> [patch|minor|major]');
    process.exit(1);
  }
}

// Run only as a script, not when imported (sync-shared.ts and tests import the helpers).
if (process.argv[1] && pathToFileURL(resolve(process.argv[1])).href === import.meta.url) main();
