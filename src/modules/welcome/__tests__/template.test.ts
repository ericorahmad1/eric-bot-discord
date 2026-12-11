import { PermissionFlagsBits, PermissionsBitField } from 'discord.js';
import { describe, expect, it } from 'vitest';
import { autoRoleProblemText, checkAutoRole, isStaffRole, type AutoRoleFacts } from '../checks.js';
import { settings } from '../settings.js';
import { DEFAULT_TEXT, renderTemplate, textFor } from '../template.js';
import { buildMessage } from '../views.js';

const USER = '800000000000000001';
const values = { userId: USER, name: 'Budi_Gamer', server: 'Base*camp', memberCount: 1234 };

describe('renderTemplate', () => {
  it('fills every placeholder, in any case', () => {
    expect(renderTemplate('{user} {NAMA} {Server} ke-{jumlah}', values)).toBe(
      `<@${USER}> Budi\\_Gamer Base\\*camp ke-1.234`,
    );
  });

  it('turns a typed \\n into a line break and trims', () => {
    expect(renderTemplate(' Halo\\n{nama} ', values)).toBe('Halo\nBudi\\_Gamer');
  });

  it('leaves unknown placeholders alone', () => {
    expect(renderTemplate('{role} {user', values)).toBe('{role} {user');
  });

  it('renders the default welcome text', () => {
    expect(renderTemplate(DEFAULT_TEXT.welcome, values)).toBe(
      `Selamat datang <@${USER}> di **Base\\*camp**! Kamu member ke-1.234.`,
    );
  });
});

describe('settings & textFor', () => {
  it('defaults: goodbye on, DM off, no auto-role, default texts', () => {
    const parsed = settings.parse({});
    expect(parsed).toEqual({
      welcomeText: null,
      goodbyeEnabled: true,
      goodbyeText: null,
      dmEnabled: false,
      dmText: null,
      autoRoleId: null,
    });
    expect(textFor(parsed, 'goodbye')).toBe(DEFAULT_TEXT.goodbye);
    expect(textFor({ ...parsed, dmText: 'Hai' }, 'dm')).toBe('Hai');
  });
});

describe('buildMessage', () => {
  const input = { ...values, avatarUrl: 'https://cdn/avatar.png', serverIconUrl: null };

  it('welcome pings only the new member', () => {
    const message = buildMessage({ embedColor: 1 }, 'welcome', 'Hai {user}', input);
    expect(message.content).toBe(`<@${USER}>`);
    expect(message.allowedMentions).toEqual({ users: [USER] });
    expect(message.embeds[0]?.toJSON().description).toBe(`Hai <@${USER}>`);
    expect(message.embeds[0]?.toJSON().thumbnail?.url).toBe(input.avatarUrl);
  });

  it('goodbye and DM ping nobody', () => {
    for (const kind of ['goodbye', 'dm'] as const) {
      const message = buildMessage({ embedColor: 1 }, kind, '{user}', input);
      expect(message.content).toBeUndefined();
      expect(message.allowedMentions).toEqual({ parse: [] });
    }
  });

  it('DM names the server', () => {
    const message = buildMessage({ embedColor: 1 }, 'dm', 'Hai', input);
    expect(message.embeds[0]?.toJSON().author?.name).toBe('Base*camp');
  });
});

describe('checkAutoRole', () => {
  const facts: AutoRoleFacts = {
    guildId: '1',
    roleId: '2',
    managed: false,
    position: 5,
    isStaff: false,
    botTopRole: 10,
    actorTopRole: 8,
  };

  it('accepts a plain role below the bot and the caller', () => {
    expect(checkAutoRole(facts)).toBeNull();
  });

  it.each([
    [{ roleId: '1' }, 'everyone'],
    [{ managed: true }, 'managed'],
    [{ isStaff: true }, 'staff'],
    [{ position: 10 }, 'above-bot'],
    [{ position: 8 }, 'above-actor'],
  ] as const)('%o → %s', (patch, problem) => {
    expect(checkAutoRole({ ...facts, ...patch })).toBe(problem);
  });

  it('skips the caller check for the server owner', () => {
    expect(checkAutoRole({ ...facts, position: 9, actorTopRole: null })).toBeNull();
  });

  it('refuses staff roles even for the server owner', () => {
    expect(checkAutoRole({ ...facts, isStaff: true, actorTopRole: null })).toBe('staff');
  });

  it('explains each problem', () => {
    expect(autoRoleProblemText('above-bot', { selfReference: 'Hamba' })).toMatch(/role Hamba/);
  });

  it('isStaffRole', () => {
    expect(isStaffRole(new PermissionsBitField(PermissionFlagsBits.KickMembers))).toBe(true);
    expect(isStaffRole(new PermissionsBitField(PermissionFlagsBits.SendMessages))).toBe(false);
  });
});
