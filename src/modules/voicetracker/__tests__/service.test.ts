import { createFakeClock, createTestDb } from '#core/testing';
import { describe, expect, it } from 'vitest';
import module from '../index.js';
import { VoiceTrackerRepository } from '../repository.js';
import { RETENTION_DAYS, startOfDay, VoiceTrackerService } from '../service.js';

const MIN = 60_000;
const HOUR = 60 * MIN;
const DAY = 24 * HOUR;
const JKT = 'Asia/Jakarta';

function setup() {
  const clock = createFakeClock(); // 2026-01-01 00:00 UTC = 07:00 in Jakarta
  const repo = new VoiceTrackerRepository(createTestDb([module]));
  return { clock, repo, service: new VoiceTrackerService(repo, clock.now) };
}

describe('startOfDay', () => {
  it('finds midnight in the time zone', () => {
    const now = Date.UTC(2026, 0, 1, 0, 0);
    expect(new Date(startOfDay(now, JKT)).toISOString()).toBe('2025-12-31T17:00:00.000Z');
    expect(new Date(startOfDay(now, 'UTC')).toISOString()).toBe('2026-01-01T00:00:00.000Z');
    const summer = Date.UTC(2026, 6, 1, 12, 0);
    expect(new Date(startOfDay(summer, 'America/New_York')).toISOString()).toBe(
      '2026-07-01T04:00:00.000Z',
    );
    expect(startOfDay(now, 'Not/AZone')).toBe(startOfDay(now, JKT));
  });
});

describe('VoiceTrackerService', () => {
  it('records joins, moves and leaves as sessions', () => {
    const { service, clock, repo } = setup();
    service.joined('g', 'u', 'c1');
    clock.advance(30 * MIN);
    service.joined('g', 'u', 'c2'); // move
    clock.advance(15 * MIN);
    service.left('g', 'u');
    const sessions = repo.recent('g', 'u', 10).reverse();
    expect(sessions.map((s) => [s.channelId, (s.leftAt ?? 0) - s.joinedAt])).toEqual([
      ['c1', 30 * MIN],
      ['c2', 15 * MIN],
    ]);
    expect(repo.openSessions('g')).toEqual([]);
  });

  it('reconciles open sessions with who is in voice', () => {
    const { service, clock, repo } = setup();
    service.joined('g', 'stays', 'c1');
    service.joined('g', 'gone', 'c1');
    service.joined('g', 'moved', 'c1');
    clock.advance(2 * HOUR);
    const lastBeat = clock.now() - HOUR;
    const result = service.reconcile(
      'g',
      [
        { userId: 'stays', channelId: 'c1' },
        { userId: 'moved', channelId: 'c2' },
        { userId: 'new', channelId: 'c2' },
      ],
      lastBeat,
    );
    expect(result).toEqual({ opened: 2, closed: 2 });
    const open = repo.openSessions('g').map((s) => [s.userId, s.channelId]);
    expect(open).toEqual([
      ['stays', 'c1'],
      ['moved', 'c2'],
      ['new', 'c2'],
    ]);
    expect(repo.recent('g', 'gone', 1)[0]?.leftAt).toBe(lastBeat);
  });

  it('never ends a session before it started', () => {
    const { service, clock, repo } = setup();
    service.joined('g', 'u', 'c1');
    service.reconcile('g', [], clock.now() - HOUR);
    const [session] = repo.recent('g', 'u', 1);
    expect(session?.leftAt).toBe(session?.joinedAt);
  });

  it('stops every open session of a guild', () => {
    const { service, repo } = setup();
    service.joined('g', 'a', 'c1');
    service.joined('g', 'b', 'c1');
    service.joined('other', 'a', 'c9');
    expect(service.stop('g')).toBe(2);
    expect(repo.openSessions('g')).toEqual([]);
    expect(repo.openSessions('other')).toHaveLength(1);
  });

  it('counts time per period, splitting a session at midnight', () => {
    const { service, clock, repo } = setup();
    const now = clock.now();
    // 23:00 → 07:00 Jakarta time: 8 hours, 7 of them today.
    repo.open('g', 'u', 'c1', now - 8 * HOUR);
    repo.closeOpen('g', 'u', now);
    // 10 days ago, 2 hours in c2.
    repo.open('g', 'u', 'c2', now - 10 * DAY);
    repo.closeOpen('g', 'u', now - 10 * DAY + 2 * HOUR);
    // 40 days ago, 1 hour.
    repo.open('g', 'u', 'c1', now - 40 * DAY);
    repo.closeOpen('g', 'u', now - 40 * DAY + HOUR);
    // Now in c3 for 20 minutes.
    repo.open('g', 'u', 'c3', now - 20 * MIN);

    const stats = service.stats('g', 'u', JKT);
    expect(stats.today).toBe(7 * HOUR + 20 * MIN);
    expect(stats.week).toBe(8 * HOUR + 20 * MIN);
    expect(stats.month).toBe(10 * HOUR + 20 * MIN);
    expect(stats.total).toBe(11 * HOUR + 20 * MIN);
    expect(stats.sessionsThisMonth).toBe(3);
    expect(stats.topChannel).toEqual({ channelId: 'c1', total: 8 * HOUR });
    expect(stats.current).toEqual({ channelId: 'c3', since: now - 20 * MIN });
    expect(stats.recent.map((s) => s.channelId)).toEqual(['c3', 'c1', 'c2', 'c1']);
  });

  it('has empty stats for someone never seen', () => {
    const { service } = setup();
    expect(service.stats('g', 'nobody', JKT)).toMatchObject({
      today: 0,
      total: 0,
      topChannel: null,
      current: null,
      recent: [],
    });
  });

  it(`deletes sessions that ended more than ${RETENTION_DAYS} days ago`, () => {
    const { service, clock, repo } = setup();
    service.joined('g', 'u', 'c1');
    clock.advance(HOUR);
    service.left('g', 'u');
    service.joined('g', 'still-here', 'c1');
    clock.advance(RETENTION_DAYS * DAY + 1);
    expect(service.cleanup()).toBe(1);
    expect(repo.openSessions('g')).toHaveLength(1);
  });

  it('keeps a heartbeat', () => {
    const { service, clock } = setup();
    expect(service.lastBeat()).toBeNull();
    service.beat();
    clock.advance(MIN);
    service.beat();
    expect(service.lastBeat()).toBe(clock.now());
  });
});
