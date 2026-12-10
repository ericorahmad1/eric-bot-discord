import { describe, expect, it } from 'vitest';
import { createGuildFilter, extractGuildId, isAllowedGuild } from '../guild-filter.js';

const DEV = '100000000000000001';
const REAL = '100000000000000002';

describe('createGuildFilter (SPEC §3)', () => {
  it('dev process serves only the test guild', () => {
    const handles = createGuildFilter({ mode: 'development', devGuildId: DEV });
    expect(handles(DEV)).toBe(true);
    expect(handles(REAL)).toBe(false);
  });

  it('production process serves every guild except the test guild', () => {
    const handles = createGuildFilter({ mode: 'production', devGuildId: DEV });
    expect(handles(DEV)).toBe(false);
    expect(handles(REAL)).toBe(true);
  });

  it('lets guild-less events through in both modes', () => {
    expect(createGuildFilter({ mode: 'development', devGuildId: DEV })(null)).toBe(true);
    expect(createGuildFilter({ mode: 'production', devGuildId: DEV })(null)).toBe(true);
  });
});

describe('isAllowedGuild', () => {
  it('allows everything when the list is empty', () => {
    expect(isAllowedGuild(REAL, [], DEV)).toBe(true);
  });
  it('always allows the test guild', () => {
    expect(isAllowedGuild(DEV, ['100000000000000009'], DEV)).toBe(true);
  });
  it('rejects unlisted guilds', () => {
    expect(isAllowedGuild(REAL, ['100000000000000009'], DEV)).toBe(false);
  });
});

describe('extractGuildId', () => {
  it('reads guildId or guild.id from event arguments', () => {
    expect(extractGuildId([{ guildId: REAL }])).toBe(REAL);
    expect(extractGuildId([{ guild: { id: REAL } }])).toBe(REAL);
    expect(extractGuildId([null, { guild: null }])).toBeNull();
    expect(extractGuildId(['text'])).toBeNull();
  });
});
