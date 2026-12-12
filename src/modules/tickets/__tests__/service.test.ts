import { createFakeClock, createTestDb } from '#core/testing';
import { describe, expect, it } from 'vitest';
import module from '../index.js';
import { TicketsRepository } from '../repository.js';
import { canManage, PENDING_TIMEOUT_MS, threadName, TicketsService } from '../service.js';

function setup() {
  const clock = createFakeClock();
  const repo = new TicketsRepository(createTestDb([module]));
  return { clock, repo, service: new TicketsService(repo, clock.now) };
}

describe('threadName', () => {
  it('pads the number and keeps within 100 characters', () => {
    expect(threadName(12, 'Rin')).toBe('🎫 0012 · Rin');
    expect(threadName(1, 'x'.repeat(200))).toHaveLength(100);
  });
});

describe('canManage', () => {
  const ticket = { openerId: 'rin' } as Parameters<typeof canManage>[0];
  it('lets the opener and staff in, nobody else', () => {
    expect(canManage(ticket, 'rin', false)).toBe(true);
    expect(canManage(ticket, 'budi', true)).toBe(true);
    expect(canManage(ticket, 'budi', false)).toBe(false);
  });
});

describe('TicketsService.reserve', () => {
  it('numbers tickets per guild', () => {
    const { service } = setup();
    const a = service.reserve('g1', 'rin');
    const b = service.reserve('g1', 'budi');
    const c = service.reserve('g2', 'rin');
    expect([a, b, c].map((r) => (r.kind === 'new' ? r.ticket.number : null))).toEqual([1, 2, 1]);
  });

  it('allows one open ticket per member', () => {
    const { service } = setup();
    const first = service.reserve('g', 'rin');
    if (first.kind !== 'new') throw new Error('expected new');
    expect(service.reserve('g', 'rin').kind).toBe('busy');
    service.attach(first.ticket, 'thread1');
    expect(service.reserve('g', 'rin')).toMatchObject({
      kind: 'existing',
      ticket: { threadId: 'thread1', number: 1 },
    });
    expect(service.close(first.ticket, 'staff')).toBe(true);
    expect(service.close(first.ticket, 'staff')).toBe(false);
    const next = service.reserve('g', 'rin');
    expect(next).toMatchObject({ kind: 'new', ticket: { number: 2 } });
  });

  it('replaces a reservation abandoned mid-creation', () => {
    const { service, clock, repo } = setup();
    const first = service.reserve('g', 'rin');
    clock.advance(PENDING_TIMEOUT_MS);
    const again = service.reserve('g', 'rin');
    expect(again.kind).toBe('new');
    if (first.kind === 'new') expect(repo.byId(first.ticket.id)).toBeNull();
  });

  it('frees the slot when a reservation is cancelled', () => {
    const { service } = setup();
    const first = service.reserve('g', 'rin');
    if (first.kind !== 'new') throw new Error('expected new');
    service.cancel(first.ticket);
    expect(service.reserve('g', 'rin')).toMatchObject({ kind: 'new', ticket: { number: 1 } });
  });

  it('records who closed it and when', () => {
    const { service, clock, repo } = setup();
    const r = service.reserve('g', 'rin');
    if (r.kind !== 'new') throw new Error('expected new');
    clock.advance(5_000);
    service.close(r.ticket, null);
    expect(repo.byId(r.ticket.id)).toMatchObject({
      status: 'closed',
      closedBy: null,
      closedAt: clock.now(),
    });
  });
});
