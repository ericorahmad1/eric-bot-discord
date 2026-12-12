import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { computeHash, readLock, writeLock, type SharedLock } from '../scripts/shared-lock.js';
import { applySync, planSync, SyncError } from '../scripts/sync-shared.js';

const SHARED = ['src/core', 'src/modules', 'scripts/shared-lock.ts'];
const dirs: string[] = [];

function repo(files: Record<string, string>, lock: Partial<SharedLock> | null = {}): string {
  const root = mkdtempSync(join(tmpdir(), 'sync-shared-'));
  dirs.push(root);
  for (const [file, content] of Object.entries(files)) {
    mkdirSync(dirname(join(root, file)), { recursive: true });
    writeFileSync(join(root, file), content);
  }
  if (lock) {
    const base: SharedLock = {
      version: '0.1.0',
      hash: '',
      shared: SHARED,
      botOnlyModules: [],
      ...lock,
    };
    // An explicit hash keeps a deliberately stale lock; otherwise record the real one.
    writeLock(root, { ...base, hash: lock.hash ?? computeHash(root, base).hash });
  }
  return root;
}

const read = (root: string, file: string) => readFileSync(join(root, file), 'utf8');

afterEach(() => {
  for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true });
});

describe('sync-shared', () => {
  it('adds, replaces and removes shared files, and takes the version', () => {
    const source = repo(
      {
        'src/core/a.ts': 'new a',
        'src/core/new.ts': 'brand new',
        'src/modules/music/index.ts': 'music',
        'src/index.ts': 'eric wiring',
      },
      { version: '0.18.0' },
    );
    const target = repo(
      {
        'src/core/a.ts': 'old a',
        'src/core/gone.ts': 'removed upstream',
        'src/modules/music/index.ts': 'music',
        'src/modules/streams/index.ts': 'kazawa only',
        'src/index.ts': 'kazawa wiring',
      },
      { version: '0.17.1', botOnlyModules: ['streams'] },
    );

    const plan = planSync(source, target);
    expect(plan.added).toEqual(['src/core/new.ts']);
    expect(plan.changed).toEqual(['src/core/a.ts']);
    expect(plan.removed).toEqual(['src/core/gone.ts']);

    applySync(source, target, plan);
    expect(read(target, 'src/core/a.ts')).toBe('new a');
    expect(read(target, 'src/core/new.ts')).toBe('brand new');
    expect(existsSync(join(target, 'src/core/gone.ts'))).toBe(false);
    // Bot-specific files and bot-only modules are left alone.
    expect(read(target, 'src/index.ts')).toBe('kazawa wiring');
    expect(read(target, 'src/modules/streams/index.ts')).toBe('kazawa only');

    const lock = readLock(target)!;
    expect(lock.version).toBe('0.18.0');
    expect(lock.hash).toBe(readLock(source)!.hash);
    expect(lock.botOnlyModules).toEqual(['streams']);
    expect(computeHash(target, lock).hash).toBe(lock.hash);
  });

  it('ignores line-ending differences', () => {
    const source = repo({ 'src/core/a.ts': 'x\ny\n' });
    const target = repo({ 'src/core/a.ts': 'x\r\ny\r\n' });
    const plan = planSync(source, target);
    expect(plan.changed).toEqual([]);
  });

  it('bootstraps a repository without shared.lock', () => {
    const source = repo({ 'src/core/a.ts': 'a', 'scripts/shared-lock.ts': 'lock' });
    const target = repo({ 'README.md': 'kazawa' }, null);
    const plan = planSync(source, target);
    expect(plan.added).toEqual(['scripts/shared-lock.ts', 'src/core/a.ts']);
    applySync(source, target, plan);
    expect(readLock(target)?.hash).toBe(readLock(source)?.hash);
  });

  it('never copies the source repository’s bot-only modules', () => {
    const source = repo(
      { 'src/core/a.ts': 'a', 'src/modules/streams/index.ts': 'kazawa only' },
      { botOnlyModules: ['streams'] },
    );
    const target = repo({ 'src/core/a.ts': 'a' });
    const plan = planSync(source, target);
    expect(plan.added).toEqual([]);
    applySync(source, target, plan);
    expect(existsSync(join(target, 'src/modules/streams'))).toBe(false);
  });

  it('keeps files of a path the source no longer shares', () => {
    const source = repo({ 'src/core/a.ts': 'a' }, { shared: ['src/core'] });
    const target = repo({ 'src/core/a.ts': 'a', 'src/modules/x/index.ts': 'x' });
    const plan = planSync(source, target);
    expect(plan.removed).toEqual([]);
  });

  it('refuses a source whose shared code is not in its shared.lock', () => {
    const source = repo({ 'src/core/a.ts': 'a' }, { hash: 'stale' });
    const target = repo({ 'src/core/a.ts': 'a' });
    expect(() => planSync(source, target)).toThrow(SyncError);
    expect(() => planSync(source, target)).toThrow(/does not match its shared.lock/);
  });

  it('refuses when this repository has unrecorded shared changes', () => {
    const source = repo({ 'src/core/a.ts': 'a' }, { version: '0.2.0' });
    const target = repo({ 'src/core/a.ts': 'a' }, { hash: 'stale' });
    expect(() => planSync(source, target)).toThrow(/not in its shared.lock/);
  });

  it('refuses to go back to an older version', () => {
    const source = repo({ 'src/core/a.ts': 'a' }, { version: '0.1.0' });
    const target = repo({ 'src/core/a.ts': 'b' }, { version: '0.2.0' });
    expect(() => planSync(source, target)).toThrow(/newer/);
  });

  it('refuses to sync a repository with itself', () => {
    const source = repo({ 'src/core/a.ts': 'a' });
    expect(() => planSync(source, source)).toThrow(/is this one/);
  });

  it('lists dependency versions that differ', () => {
    const source = repo({
      'src/core/a.ts': 'a',
      'package.json': JSON.stringify({ dependencies: { zod: '4.6.7', 'new-lib': '1.0.0' } }),
    });
    const target = repo({
      'src/core/a.ts': 'a',
      'package.json': JSON.stringify({ dependencies: { zod: '4.5.0' } }),
    });
    expect(planSync(source, target).dependencies).toEqual([
      'new-lib: (missing) → 1.0.0',
      'zod: 4.5.0 → 4.6.7',
    ]);
  });
});
