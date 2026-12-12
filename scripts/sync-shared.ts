/**
 * Copies the shared code of another bot repository into this one (SPEC §17.5).
 *
 *   pnpm sync-shared <path-to-other-repo> [--dry-run]
 *
 * The other repository must be clean (its shared code matches its shared.lock)
 * and must not be older than this one. Shared files are added, replaced or
 * removed so both repositories hold the same shared code; bot-only modules of
 * either side are never touched. shared.lock then takes the other repository's
 * version, hash and shared paths, and keeps this repository's bot-only modules.
 * Review the result with `git diff` and open it as a PR:
 * `chore(shared): sync vX.Y.Z from <repo>`.
 */
import { copyFileSync, existsSync, mkdirSync, readFileSync, rmSync } from 'node:fs';
import { basename, dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import {
  compareVersions,
  computeHash,
  DEFAULT_LOCK,
  readLock,
  readNormalised,
  sharedFiles,
  writeLock,
  type SharedLock,
} from './shared-lock.js';

export interface SyncPlan {
  from: SharedLock;
  /** This repository's lock as it will be written. */
  next: SharedLock;
  added: string[];
  changed: string[];
  removed: string[];
  /** Dependencies whose declared version differs; shared code may need the other one. */
  dependencies: string[];
}

export class SyncError extends Error {}

function dependenciesOf(root: string): Map<string, string> {
  const path = join(root, 'package.json');
  const found = new Map<string, string>();
  if (!existsSync(path)) return found;
  const pkg = JSON.parse(readFileSync(path, 'utf8')) as Record<string, unknown>;
  for (const field of ['dependencies', 'devDependencies']) {
    const entries = (pkg[field] ?? {}) as Record<string, string>;
    for (const [name, version] of Object.entries(entries)) found.set(name, version);
  }
  return found;
}

function dependencyDifferences(sourceRoot: string, targetRoot: string): string[] {
  const source = dependenciesOf(sourceRoot);
  const target = dependenciesOf(targetRoot);
  const lines: string[] = [];
  for (const [name, version] of source) {
    const mine = target.get(name);
    if (mine !== version) lines.push(`${name}: ${mine ?? '(missing)'} → ${version}`);
  }
  return lines.sort();
}

/** Works out what a sync would change, without writing anything. */
export function planSync(sourceRoot: string, targetRoot: string): SyncPlan {
  if (resolve(sourceRoot) === resolve(targetRoot)) {
    throw new SyncError('The other repository is this one.');
  }
  const from = readLock(sourceRoot);
  if (!from) throw new SyncError(`${sourceRoot} has no shared.lock.`);
  if (computeHash(sourceRoot, from).hash !== from.hash) {
    throw new SyncError(
      `The shared code in ${sourceRoot} does not match its shared.lock (v${from.version}). ` +
        'Bump and merge it there first.',
    );
  }

  const existing = readLock(targetRoot);
  const mine = existing ?? { ...DEFAULT_LOCK };
  if (existing) {
    if (computeHash(targetRoot, existing).hash !== existing.hash) {
      throw new SyncError(
        `This repository has shared changes that are not in its shared.lock (v${existing.version}). ` +
          'Bump them (and sync them the other way) or discard them first.',
      );
    }
    if (compareVersions(existing.version, from.version) > 0) {
      throw new SyncError(
        `This repository is newer (v${existing.version}) than ${sourceRoot} (v${from.version}). ` +
          'Sync the other way.',
      );
    }
  }

  // Bot-only modules of either repository stay out of the copy.
  const skipped = [...new Set([...from.botOnlyModules, ...mine.botOnlyModules])];
  const theirs = sharedFiles(sourceRoot, from.shared, skipped);
  // Only paths the other repository shares: a path it stopped sharing is now bot-specific
  // here too, so its files stay.
  const ours = sharedFiles(targetRoot, from.shared, skipped);
  const theirSet = new Set(theirs);
  const ourSet = new Set(ours);

  const added = theirs.filter((file) => !ourSet.has(file));
  const changed = theirs.filter(
    (file) =>
      ourSet.has(file) &&
      readNormalised(join(sourceRoot, file)) !== readNormalised(join(targetRoot, file)),
  );
  const removed = ours.filter((file) => !theirSet.has(file));

  return {
    from,
    next: {
      version: from.version,
      hash: from.hash,
      shared: [...from.shared],
      botOnlyModules: [...mine.botOnlyModules],
    },
    added,
    changed,
    removed,
    dependencies: dependencyDifferences(sourceRoot, targetRoot),
  };
}

/** Applies a plan, then checks that this repository now hashes like the other one. */
export function applySync(sourceRoot: string, targetRoot: string, plan: SyncPlan): void {
  for (const file of [...plan.added, ...plan.changed]) {
    const destination = join(targetRoot, file);
    mkdirSync(dirname(destination), { recursive: true });
    copyFileSync(join(sourceRoot, file), destination);
  }
  for (const file of plan.removed) rmSync(join(targetRoot, file));

  const result = computeHash(targetRoot, plan.next);
  if (result.hash !== plan.from.hash) {
    throw new SyncError(
      'After copying, the shared code still differs from the other repository. ' +
        'Check that both shared.lock files list the same bot-only modules. ' +
        'shared.lock was not changed; see `git status`, and `git restore .` undoes the copy.',
    );
  }
  writeLock(targetRoot, plan.next);
}

function printList(title: string, mark: string, files: string[]): void {
  if (files.length === 0) return;
  console.log(`${title} (${files.length}):`);
  for (const file of files) console.log(`  ${mark} ${file}`);
}

function main(): void {
  const root = join(dirname(fileURLToPath(import.meta.url)), '..');
  const args = process.argv.slice(2);
  const dryRun = args.includes('--dry-run');
  const source = args.find((arg) => !arg.startsWith('--'));
  if (!source) {
    console.error('Usage: pnpm sync-shared <path-to-other-repo> [--dry-run]');
    process.exit(1);
  }
  const sourceRoot = resolve(source);

  let plan: SyncPlan;
  try {
    plan = planSync(sourceRoot, root);
  } catch (error) {
    if (error instanceof SyncError) {
      console.error(`✖ ${error.message}`);
      process.exit(1);
    }
    throw error;
  }

  const total = plan.added.length + plan.changed.length + plan.removed.length;
  const current = readLock(root)?.version ?? 'none';
  console.log(`Shared code: v${current} → v${plan.from.version} from ${basename(sourceRoot)}`);
  if (total === 0 && current === plan.from.version) {
    console.log('✔ Already in sync.');
    return;
  }
  printList('Added', '+', plan.added);
  printList('Changed', '~', plan.changed);
  printList('Removed', '-', plan.removed);
  if (plan.dependencies.length > 0) {
    console.log('\n⚠ package.json differs; the shared code may need these versions:');
    for (const line of plan.dependencies) console.log(`  ${line}`);
  }

  if (dryRun) {
    console.log('\nDry run: nothing written.');
    return;
  }
  try {
    applySync(sourceRoot, root, plan);
  } catch (error) {
    if (error instanceof SyncError) {
      console.error(`✖ ${error.message}`);
      process.exit(1);
    }
    throw error;
  }
  console.log(
    `\n✔ shared.lock → v${plan.from.version}. Next: review \`git diff\`, run \`pnpm check\`, ` +
      `and open a PR "chore(shared): sync v${plan.from.version} from ${basename(sourceRoot)}".`,
  );
}

if (process.argv[1] && pathToFileURL(resolve(process.argv[1])).href === import.meta.url) main();
