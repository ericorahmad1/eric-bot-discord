import { createFakeClock, createTestDb } from '#core/testing';
import { describe, expect, it, vi } from 'vitest';
import module from '../index.js';
import { AuditRecorder, RecentActions, stripContent } from '../recorder.js';
import { AuditRepository } from '../repository.js';

describe('stripContent', () => {
  it('removes message text and marks it hidden', () => {
    expect(
      stripContent({
        guildId: 'g',
        type: 'message.edited',
        data: { before: 'a', after: 'b', url: 'u' },
      }).data,
    ).toEqual({ url: 'u', contentHidden: true });
  });
  it('leaves entries without text alone', () => {
    const entry = { guildId: 'g', type: 'member.joined' as const, data: { username: 'x' } };
    expect(stripContent(entry)).toBe(entry);
  });
});

describe('RecentActions', () => {
  it('matches once, within the window', () => {
    const clock = createFakeClock();
    const recent = new RecentActions(clock.now, 1_000);
    recent.mark('ban:1');
    expect(recent.consume('ban:1')).toBe(true);
    expect(recent.consume('ban:1')).toBe(false);
    recent.mark('ban:2');
    clock.advance(2_000);
    expect(recent.consume('ban:2')).toBe(false);
  });
});

describe('AuditRecorder', () => {
  function setup(storeContent: boolean, post = vi.fn(() => Promise.resolve())) {
    const clock = createFakeClock();
    const repository = new AuditRepository(createTestDb([module]));
    const onPostError = vi.fn();
    const recorder = new AuditRecorder({
      repository,
      now: clock.now,
      storeContent: () => storeContent,
      post,
      onPostError,
    });
    return { recorder, repository, post, onPostError };
  }

  it('stores and posts, applying the content policy', async () => {
    const { recorder, repository, post } = setup(false);
    await recorder.record({
      guildId: 'g',
      type: 'message.deleted',
      targetId: 'u',
      data: { content: 'rahasia' },
    });
    const [stored] = repository.forUser('g', 'u', 5);
    expect(stored?.data).toEqual({ contentHidden: true });
    expect(post).toHaveBeenCalledOnce();
  });

  it('keeps content when allowed', async () => {
    const { recorder, repository } = setup(true);
    await recorder.record({
      guildId: 'g',
      type: 'message.deleted',
      targetId: 'u',
      data: { content: 'halo' },
    });
    expect(repository.forUser('g', 'u', 5)[0]?.data).toEqual({ content: 'halo' });
  });

  it('still stores when posting fails', async () => {
    const { recorder, repository, onPostError } = setup(
      true,
      vi.fn(() => Promise.reject(new Error('no access'))),
    );
    await recorder.record({ guildId: 'g', type: 'member.left', targetId: 'u' });
    expect(repository.forUser('g', 'u', 5)).toHaveLength(1);
    expect(onPostError).toHaveBeenCalledOnce();
  });
});

describe('AuditRepository', () => {
  it('finds entries by actor or target and deletes old ones', () => {
    const repository = new AuditRepository(createTestDb([module]));
    repository.insert(
      { guildId: 'g', type: 'moderation.kick', actorId: 'mod', targetId: 'u' },
      1_000,
    );
    repository.insert({ guildId: 'g', type: 'member.joined', targetId: 'u' }, 5_000);
    repository.insert({ guildId: 'other', type: 'member.joined', targetId: 'u' }, 5_000);
    expect(repository.forUser('g', 'u', 10).map((e) => e.type)).toEqual([
      'member.joined',
      'moderation.kick',
    ]);
    expect(repository.forUser('g', 'mod', 10)).toHaveLength(1);
    expect(repository.deleteOlderThan(2_000)).toBe(1);
    expect(repository.forUser('g', 'u', 10)).toHaveLength(1);
  });
});
