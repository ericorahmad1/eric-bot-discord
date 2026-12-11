import { describe, expect, it } from 'vitest';
import { admit, TrackQueue, type Limits } from '../queue.js';
import type { QueueItem, Track } from '../track.js';
import type { Resolved } from '../ytdlp.js';

const track = (title: string, over: Partial<Track> = {}): Track => ({
  title,
  url: `https://www.youtube.com/watch?v=${title}`,
  source: 'youtube',
  durationMs: 180_000,
  author: null,
  thumbnail: null,
  live: false,
  ...over,
});

const item = (title: string, requesterId = 'u1'): QueueItem => ({
  track: track(title),
  requesterId,
  stream: null,
});

const titles = (queue: TrackQueue) => queue.items.map((i) => i.track.title);

function queueOf(...names: string[]): TrackQueue {
  const queue = new TrackQueue();
  queue.add(names.map((name) => item(name)));
  queue.advance('ended');
  return queue;
}

describe('TrackQueue', () => {
  it('plays in order and ends', () => {
    const queue = queueOf('a', 'b');
    expect(queue.current?.track.title).toBe('a');
    expect(queue.advance('ended')?.track.title).toBe('b');
    expect(queue.advance('ended')).toBeNull();
    expect(queue.size).toBe(0);
  });

  it('repeats one track only when it ends by itself', () => {
    const queue = queueOf('a', 'b');
    queue.loop = 'track';
    expect(queue.advance('ended')?.track.title).toBe('a');
    expect(queue.peekNext()?.track.title).toBe('a');
    expect(queue.advance('skipped')?.track.title).toBe('b');
  });

  it('repeats the queue, but drops a failed track', () => {
    const queue = queueOf('a', 'b');
    queue.loop = 'queue';
    expect(queue.advance('ended')?.track.title).toBe('b');
    expect(titles(queue)).toEqual(['a']);
    expect(queue.advance('failed')?.track.title).toBe('a');
    expect(titles(queue)).toEqual([]);
    expect(queue.peekNext()?.track.title).toBe('a');
  });

  it('removes by 1-based position and refuses others', () => {
    const queue = queueOf('a', 'b', 'c');
    expect(queue.remove(0)).toBeNull();
    expect(queue.remove(3)).toBeNull();
    expect(queue.remove(2)?.track.title).toBe('c');
    expect(titles(queue)).toEqual(['b']);
  });

  it('shuffles only the waiting tracks', () => {
    const queue = queueOf('a', 'b', 'c', 'd');
    queue.shuffle(() => 0);
    expect(queue.current?.track.title).toBe('a');
    expect([...titles(queue)].sort()).toEqual(['b', 'c', 'd']);
    expect(titles(queue)).not.toEqual(['b', 'c', 'd']);
  });

  it('counts the playing track for its requester', () => {
    const queue = new TrackQueue();
    queue.add([item('a', 'u1'), item('b', 'u2'), item('c', 'u1')]);
    queue.advance('ended');
    expect(queue.countFor('u1')).toBe(2);
    expect(queue.size).toBe(3);
  });
});

describe('admit', () => {
  const limits: Limits = { maxQueue: 5, maxPerUser: 3, maxTrackMs: 3 * 3_600_000 };
  const resolved = (...tracks: Track[]): Resolved[] =>
    tracks.map((t) => ({ track: t, stream: null }));

  it('accepts within limits', () => {
    const result = admit(new TrackQueue(), 'u1', resolved(track('a'), track('b')), limits);
    expect(result.accepted.map((i) => i.requesterId)).toEqual(['u1', 'u1']);
    expect(result).toMatchObject({ live: 0, tooLong: 0, dropped: 0, limitedBy: null });
  });

  it('skips live streams and tracks over three hours', () => {
    const result = admit(
      new TrackQueue(),
      'u1',
      resolved(
        track('live', { live: true, durationMs: null }),
        track('long', { durationMs: 3 * 3_600_000 + 1 }),
        track('ok', { durationMs: null }),
      ),
      limits,
    );
    expect(result.accepted.map((i) => i.track.title)).toEqual(['ok']);
    expect(result).toMatchObject({ live: 1, tooLong: 1 });
  });

  it('stops at the per-member limit', () => {
    const queue = queueOf('mine');
    const result = admit(queue, 'u1', resolved(track('a'), track('b'), track('c')), limits);
    expect(result.accepted).toHaveLength(2);
    expect(result).toMatchObject({ dropped: 1, limitedBy: 'user' });
  });

  it('stops at the queue limit', () => {
    const queue = new TrackQueue();
    queue.add(['a', 'b', 'c', 'd'].map((n) => item(n, 'other')));
    const result = admit(queue, 'u1', resolved(track('x'), track('y')), limits);
    expect(result.accepted).toHaveLength(1);
    expect(result).toMatchObject({ dropped: 1, limitedBy: 'queue' });
  });
});
