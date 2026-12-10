import { createFakeClock, createTestDb } from '#core/testing';
import { describe, expect, it } from 'vitest';
import module from '../index.js';
import { ModerationRepository } from '../repository.js';
import { WarningService } from '../service.js';

const G = 'guild';

function setup() {
  const clock = createFakeClock();
  const service = new WarningService(new ModerationRepository(createTestDb([module])), clock.now);
  return { service, clock };
}

describe('WarningService', () => {
  it('records warnings and counts the active ones per user', () => {
    const { service, clock } = setup();
    const first = service.warn({ guildId: G, userId: 'u1', moderatorId: 'm', reason: 'spam' });
    clock.advance(1_000);
    const second = service.warn({ guildId: G, userId: 'u1', moderatorId: 'm', reason: null });
    service.warn({ guildId: G, userId: 'u2', moderatorId: 'm', reason: 'x' });
    expect(first.activeCount).toBe(1);
    expect(second.activeCount).toBe(2);
    const { warnings, activeCount } = service.list(G, 'u1');
    expect(activeCount).toBe(2);
    expect(warnings.map((w) => w.id)).toEqual([second.id, first.id]);
  });

  it('revokes once, per guild', () => {
    const { service } = setup();
    const { id } = service.warn({ guildId: G, userId: 'u1', moderatorId: 'm', reason: 'spam' });
    expect(service.revoke('other-guild', id, 'm').result).toBe('not-found');
    expect(service.revoke(G, id, 'm').result).toBe('revoked');
    expect(service.revoke(G, id, 'm').result).toBe('already-revoked');
    expect(service.list(G, 'u1').activeCount).toBe(0);
  });
});
