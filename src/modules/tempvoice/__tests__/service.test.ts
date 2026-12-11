import { createFakeClock } from '#core/testing';
import { describe, expect, it } from 'vitest';
import { canClaim, canManage, CREATE_COOLDOWN_MS, CreateGuard, renderName } from '../service.js';

const temp = { channelId: 'c', guildId: 'g', ownerId: 'owner', createdAt: 0 };

describe('renderName', () => {
  it('fills in the owner name and stays within 100 characters', () => {
    expect(renderName('🔊 {nama}', 'Rin')).toBe('🔊 Rin');
    expect(renderName('Ruang {nama} & {nama}', 'A')).toBe('Ruang A & A');
    expect(renderName('{nama}', 'x'.repeat(150))).toHaveLength(100);
    expect(renderName('   {nama}  ', '')).toBe('Voice');
  });
});

describe('access', () => {
  it('lets the owner and mods manage', () => {
    expect(canManage(temp, 'owner', false)).toBe(true);
    expect(canManage(temp, 'other', false)).toBe(false);
    expect(canManage(temp, 'other', true)).toBe(true);
  });

  it('lets others claim only after the owner left', () => {
    expect(canClaim(temp, 'other', true)).toBe(false);
    expect(canClaim(temp, 'other', false)).toBe(true);
    expect(canClaim(temp, 'owner', false)).toBe(false);
  });
});

describe('CreateGuard', () => {
  it('allows one creation at a time and one per cooldown', () => {
    const clock = createFakeClock();
    const guard = new CreateGuard(clock.now);
    expect(guard.tryStart('g:u')).toBe(true);
    expect(guard.tryStart('g:u')).toBe(false);
    expect(guard.tryStart('g:other')).toBe(true);
    guard.finish('g:u');
    expect(guard.tryStart('g:u')).toBe(false);
    clock.advance(CREATE_COOLDOWN_MS);
    expect(guard.tryStart('g:u')).toBe(true);
  });
});
