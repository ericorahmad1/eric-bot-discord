import { PermissionFlagsBits, PermissionsBitField } from 'discord.js';
import { describe, expect, it } from 'vitest';
import { hasAccess, resolveAccessLevel, type AccessPolicy } from '../access.js';

const OWNER = '111111111111111111';
const ADMIN_ROLE = '222222222222222222';
const MOD_ROLE = '333333333333333333';

function policy(trustDiscordPermissions: boolean): AccessPolicy {
  return {
    ownerIds: [OWNER],
    guildConfig: { adminRoleId: ADMIN_ROLE, modRoleId: MOD_ROLE },
    botConfig: { access: { trustDiscordPermissions } },
  };
}

const perms = (...flags: bigint[]) => new PermissionsBitField(flags);

describe('resolveAccessLevel', () => {
  it('owners outrank everything', () => {
    expect(
      resolveAccessLevel({ userId: OWNER, roleIds: [], permissions: null }, policy(false)),
    ).toBe('owner');
  });

  it('configured roles grant admin and mod', () => {
    expect(
      resolveAccessLevel({ userId: '1', roleIds: [ADMIN_ROLE], permissions: null }, policy(false)),
    ).toBe('admin');
    expect(
      resolveAccessLevel({ userId: '1', roleIds: [MOD_ROLE], permissions: null }, policy(false)),
    ).toBe('mod');
  });

  it('ignores Discord permissions when the bot does not trust them (Eric Bot)', () => {
    const subject = {
      userId: '1',
      roleIds: [],
      permissions: perms(PermissionFlagsBits.ManageGuild),
    };
    expect(resolveAccessLevel(subject, policy(false))).toBe('everyone');
  });

  it('maps Discord permissions when trusted (Kazawa Bot)', () => {
    expect(
      resolveAccessLevel(
        { userId: '1', roleIds: [], permissions: perms(PermissionFlagsBits.ManageGuild) },
        policy(true),
      ),
    ).toBe('admin');
    expect(
      resolveAccessLevel(
        { userId: '1', roleIds: [], permissions: perms(PermissionFlagsBits.ModerateMembers) },
        policy(true),
      ),
    ).toBe('mod');
  });

  it('treats unset roles as no role', () => {
    const p: AccessPolicy = {
      ...policy(false),
      guildConfig: { adminRoleId: null, modRoleId: null },
    };
    expect(resolveAccessLevel({ userId: '1', roleIds: [], permissions: null }, p)).toBe('everyone');
  });
});

describe('hasAccess', () => {
  it('is hierarchical', () => {
    const admin = { userId: '1', roleIds: [ADMIN_ROLE], permissions: null };
    expect(hasAccess('mod', admin, policy(false))).toBe(true);
    expect(hasAccess('admin', admin, policy(false))).toBe(true);
    expect(hasAccess('owner', admin, policy(false))).toBe(false);
    expect(
      hasAccess('everyone', { userId: '2', roleIds: [], permissions: null }, policy(false)),
    ).toBe(true);
  });
});
