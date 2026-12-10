import { PermissionFlagsBits, PermissionsBitField } from 'discord.js';
import { describe, expect, it } from 'vitest';
import { checkRole, isStaffRole, roleProblemText, type RoleFacts } from '../checks.js';

const base: RoleFacts = {
  guildId: 'g',
  roleId: 'r',
  roleManaged: false,
  rolePosition: 5,
  roleIsStaff: false,
  botTopRole: 20,
  actorId: 'a',
  actorTopRole: 10,
  actorIsBoss: false,
  targetId: 't',
  targetTopRole: 3,
};

describe('checkRole', () => {
  it('allows a normal role below everyone involved', () => {
    expect(checkRole(base)).toBeNull();
  });

  it.each([
    ['everyone', { roleId: 'g' }],
    ['managed', { roleManaged: true }],
    ['not-member', { targetTopRole: null }],
    ['role-above-bot', { rolePosition: 20 }],
    ['staff-role', { roleIsStaff: true }],
    ['role-above-actor', { rolePosition: 10 }],
    ['target-above-actor', { targetTopRole: 10 }],
  ] as const)('%s', (problem, change) => {
    expect(checkRole({ ...base, ...change })).toBe(problem);
  });

  it('lets the server owner or a bot owner hand out staff roles', () => {
    expect(
      checkRole({ ...base, roleIsStaff: true, rolePosition: 15, actorIsBoss: true }),
    ).toBeNull();
  });

  it('never lets anyone go above the bot', () => {
    expect(checkRole({ ...base, rolePosition: 25, actorIsBoss: true })).toBe('role-above-bot');
  });

  it('lets members change their own roles below them', () => {
    expect(checkRole({ ...base, targetId: 'a', targetTopRole: 10 })).toBeNull();
  });
});

describe('isStaffRole', () => {
  it('flags roles that can manage the server', () => {
    expect(isStaffRole(new PermissionsBitField(PermissionFlagsBits.BanMembers))).toBe(true);
    expect(isStaffRole(new PermissionsBitField(PermissionFlagsBits.Administrator))).toBe(true);
    expect(isStaffRole(new PermissionsBitField(PermissionFlagsBits.SendMessages))).toBe(false);
  });
});

describe('roleProblemText', () => {
  it('speaks in the bot persona', () => {
    expect(roleProblemText('role-above-bot', { selfReference: 'Hamba' })).toMatch(/role Hamba/);
  });
});
