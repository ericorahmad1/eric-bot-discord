import { describe, expect, it } from 'vitest';
import { checkTarget, problemText, type TargetFacts } from '../checks.js';

const facts = (patch: Partial<TargetFacts> = {}): TargetFacts => ({
  actorId: 'mod',
  actorTopRole: 10,
  actorIsBotOwner: false,
  guildOwnerId: 'guild-owner',
  botId: 'bot',
  botTopRole: 20,
  ownerIds: ['bot-owner'],
  targetId: 'member',
  targetTopRole: 5,
  ...patch,
});

describe('checkTarget', () => {
  it('allows a moderator to act on a lower member', () => {
    expect(checkTarget('kick', facts())).toBeNull();
  });

  it('protects self, the bot, the server owner and bot owners', () => {
    expect(checkTarget('warn', facts({ targetId: 'mod' }))).toBe('self');
    expect(checkTarget('ban', facts({ targetId: 'bot' }))).toBe('bot');
    expect(checkTarget('ban', facts({ targetId: 'guild-owner' }))).toBe('server-owner');
    expect(checkTarget('timeout', facts({ targetId: 'bot-owner' }))).toBe('bot-owner');
  });

  it('blocks equal or higher roles, except for bot owners and the server owner', () => {
    expect(checkTarget('kick', facts({ targetTopRole: 10 }))).toBe('above-actor');
    expect(checkTarget('kick', facts({ targetTopRole: 10, actorIsBotOwner: true }))).toBeNull();
    expect(checkTarget('kick', facts({ targetTopRole: 10, actorId: 'guild-owner' }))).toBeNull();
  });

  it('needs the bot role above the target, except for warnings', () => {
    const high = facts({ actorIsBotOwner: true, targetTopRole: 25 });
    expect(checkTarget('timeout', high)).toBe('above-bot');
    expect(checkTarget('warn', high)).toBeNull();
  });

  it('allows banning users who are not in the server, nothing else', () => {
    expect(checkTarget('ban', facts({ targetTopRole: null }))).toBeNull();
    expect(checkTarget('kick', facts({ targetTopRole: null }))).toBe('not-member');
  });
});

describe('problemText', () => {
  it("speaks in the bot's own voice", () => {
    expect(problemText('bot', { selfReference: 'Hamba' })).toBe(
      'Hamba tidak bisa melakukan itu pada diri Hamba sendiri.',
    );
    expect(problemText('bot', { selfReference: 'saya' })).toBe(
      'Saya tidak bisa melakukan itu pada diri saya sendiri.',
    );
    expect(problemText('above-bot', { selfReference: 'Hamba' })).toMatch(
      /^Role user itu .* role Hamba\./,
    );
  });
});
