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
import { dirname, join, relative, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

interface SharedLock {
  version: string;
  hash: string;
  /** Files and folders that must be identical in every bot repository. */
  shared: string[];
  /** Module folders under src/modules that belong to this bot only. */
  botOnlyModules: string[];
}

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const lockPath = join(root, 'shared.lock');

const DEFAULT_LOCK: SharedLock = {
  version: '0.0.0',
  hash: '',
  shared: [
    'src/core',
    'src/modules',
    'templates',
    'eslint',
    'scripts/new-module.ts',
    'scripts/shared-lock.ts',
  ],
  botOnlyModules: [],
};

function readLock(): SharedLock {
  if (!existsSync(lockPath)) return { ...DEFAULT_LOCK };
  return JSON.parse(readFileSync(lockPath, 'utf8')) as SharedLock;
}

function listFiles(path: string): string[] {
  if (!existsSync(path)) return [];
  if (statSync(path).isFile()) return [path];
  return readdirSync(path).flatMap((entry) => listFiles(join(path, entry)));
}

export function computeHash(lock: SharedLock): { hash: string; files: number } {
  const excluded = lock.botOnlyModules.map((name) => join(root, 'src', 'modules', name) + sep);
  const files = lock.shared
    .flatMap((path) => listFiles(join(root, path)))
    .filter((file) => !excluded.some((prefix) => file.startsWith(prefix)))
    .map((file) => relative(root, file).split(sep).join('/'))
    .sort();
  const hash = createHash('sha256');
  for (const file of files) {
    // Normalise line endings so Windows checkouts hash the same as Linux CI.
    const content = readFileSync(join(root, file), 'utf8').replaceAll('\r\n', '\n');
    hash.update(`${file}\0${content}\0`);
  }
  return { hash: hash.digest('hex'), files: files.length };
}

function bump(version: string, part: string): string {
  const [major = 0, minor = 0, patch = 0] = version.split('.').map(Number);
  if (part === 'major') return `${major + 1}.0.0`;
  if (part === 'minor') return `${major}.${minor + 1}.0`;
  if (part === 'patch') return `${major}.${minor}.${patch + 1}`;
  console.error('Usage: pnpm shared:bump <patch|minor|major>');
  process.exit(1);
}

const [command, part] = process.argv.slice(2);
const lock = readLock();
const current = computeHash(lock);

if (command === 'check') {
  if (!existsSync(lockPath)) {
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
  const next: SharedLock = { ...lock, version: bump(lock.version, part ?? ''), hash: current.hash };
  writeFileSync(lockPath, `${JSON.stringify(next, null, 2)}\n`);
  console.log(`✔ shared.lock → v${next.version} (${current.files} files)`);
} else {
  console.error('Usage: shared-lock.ts <check|bump> [patch|minor|major]');
  process.exit(1);
}
