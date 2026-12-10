import { createFakeClock, createTestDb } from '#core/testing';
import { describe, expect, it } from 'vitest';
import module from '../index.js';
import { __Module__Repository } from '../repository.js';
import { __Module__Service } from '../service.js';

describe('__Module__Service', () => {
  it('greets and counts per user', () => {
    const db = createTestDb([module]);
    const service = new __Module__Service(new __Module__Repository(db), createFakeClock().now);
    expect(service.greet('g', 'u', 'Halo', 'Eric')).toEqual({ text: 'Halo, Eric!', count: 1 });
    expect(service.greet('g', 'u', 'Halo', 'Eric').count).toBe(2);
    expect(service.greet('g', 'other', 'Halo', 'Rin').count).toBe(1);
  });
});
