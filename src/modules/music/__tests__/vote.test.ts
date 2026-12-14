import { describe, expect, it } from 'vitest';
import type { QueueItem } from '../track.js';
import { needsVote, votesNeeded, VoteBox, type SkipRequest } from '../vote.js';

const request = (extra: Partial<SkipRequest> = {}): SkipRequest => ({
  rule: 'dj-vote',
  memberId: 'm1',
  isMod: false,
  memberRoleIds: new Set(),
  djRoleId: 'dj',
  requesterId: 'someone',
  listenerIds: ['m1', 'm2', 'm3'],
  ...extra,
});

const item = (id: string) =>
  ({ track: { id }, requesterId: 'r', stream: null }) as never as QueueItem;

describe('votesNeeded', () => {
  it('asks for more than half of the listeners', () => {
    expect([3, 4, 5, 6, 10].map(votesNeeded)).toEqual([2, 3, 3, 4, 6]);
  });
});

describe('needsVote', () => {
  it('never asks for a vote under the open rule', () => {
    expect(needsVote(request({ rule: 'open' }))).toBe(false);
  });

  it('asks a plain member when more than 2 listen', () => {
    expect(needsVote(request())).toBe(true);
    expect(needsVote(request({ listenerIds: ['m1', 'm2'] }))).toBe(false);
  });

  it('lets mods, the DJ role and the requester through', () => {
    expect(needsVote(request({ isMod: true }))).toBe(false);
    expect(needsVote(request({ memberRoleIds: new Set(['dj']) }))).toBe(false);
    expect(needsVote(request({ requesterId: 'm1' }))).toBe(false);
  });

  it('ignores roles when no DJ role is set', () => {
    expect(needsVote(request({ djRoleId: null, memberRoleIds: new Set(['dj']) }))).toBe(true);
  });
});

describe('VoteBox', () => {
  it('passes on a majority and starts over afterwards', () => {
    const box = new VoteBox();
    const a = item('a');
    const listeners = ['m1', 'm2', 'm3'];
    expect(box.add('skip', a, 'm1', listeners)).toEqual({ status: 'counted', count: 1, needed: 2 });
    expect(box.add('skip', a, 'm1', listeners).status).toBe('already');
    expect(box.add('skip', a, 'm2', listeners)).toEqual({ status: 'passed', count: 2, needed: 2 });
    expect(box.add('skip', a, 'm3', listeners).count).toBe(1);
  });

  it('drops the votes when the track changes', () => {
    const box = new VoteBox();
    box.add('skip', item('a'), 'm1', ['m1', 'm2', 'm3', 'm4']);
    expect(box.add('skip', item('b'), 'm2', ['m1', 'm2', 'm3', 'm4']).count).toBe(1);
  });
});
