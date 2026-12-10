import { describe, expect, it } from 'vitest';
import { defineBotConfig } from '../../config/bot-config.js';
import {
  selfRef,
  addressFor,
  hourIn,
  mentionGreeting,
  stripBotMention,
  timeOfDayGreeting,
} from '../persona.js';

const OWNER = '100000000000000001';
const MEMBER = '100000000000000002';
const BOT = '100000000000000003';
const JAKARTA = 'Asia/Jakarta';
/** 2026-01-01 at the given hour in Jakarta (UTC+7). */
const jakarta = (hour: number) => new Date(Date.UTC(2026, 0, 1, hour - 7));

describe('addressFor', () => {
  it('uses the owner title for owners only', () => {
    const persona = { ownerTitle: 'Tuan' };
    expect(addressFor({ id: OWNER, displayName: 'Erico' }, [OWNER], persona)).toBe('Tuan');
    expect(addressFor({ id: MEMBER, displayName: 'Budi' }, [OWNER], persona)).toBe('Budi');
  });

  it('falls back to the display name without a title', () => {
    expect(addressFor({ id: OWNER, displayName: 'Erico' }, [OWNER], { ownerTitle: null })).toBe(
      'Erico',
    );
  });
});

describe('selfRef', () => {
  it('capitalises only at the start of a sentence', () => {
    expect(selfRef({ selfReference: 'saya' })).toBe('saya');
    expect(selfRef({ selfReference: 'saya' }, true)).toBe('Saya');
    expect(selfRef({ selfReference: 'Hamba' })).toBe('Hamba');
  });
});

describe('time of day', () => {
  it('reads the hour in the configured time zone', () => {
    expect(hourIn(jakarta(0), JAKARTA)).toBe(0);
    expect(hourIn(jakarta(23), JAKARTA)).toBe(23);
  });

  it.each([
    [3, 'Selamat malam'],
    [4, 'Selamat pagi'],
    [10, 'Selamat pagi'],
    [11, 'Selamat siang'],
    [15, 'Selamat sore'],
    [18, 'Selamat malam'],
  ])('%i:00 → %s', (hour, greeting) => {
    expect(timeOfDayGreeting(jakarta(hour), JAKARTA)).toBe(greeting);
  });
});

describe('mentionGreeting', () => {
  const base = {
    addressAs: 'Tuan',
    self: 'saya',
    botName: 'Eric Bot',
    now: jakarta(8),
    timeZone: JAKARTA,
    pick: () => 0,
  };

  it('greets with the title and points to help', () => {
    expect(mentionGreeting({ ...base, prefixHelp: '!help' })).toBe(
      'Selamat pagi, Tuan! Ada yang bisa saya bantu?\nKetik `/help` atau `!help` untuk melihat perintah yang tersedia.',
    );
  });

  it('refers to itself with the configured word', () => {
    expect(mentionGreeting({ ...base, self: 'Hamba', prefixHelp: null })).toMatch(
      /^Selamat pagi, Tuan! Ada yang bisa Hamba bantu\?/,
    );
    expect(mentionGreeting({ ...base, self: 'Hamba', prefixHelp: null, pick: () => 3 })).toMatch(
      /Hamba di sini kalau dibutuhkan/,
    );
  });

  it('omits the prefix hint when prefix commands are off', () => {
    expect(mentionGreeting({ ...base, prefixHelp: null })).not.toContain('!help');
  });

  it('varies the wording', () => {
    const texts = new Set(
      [0, 1, 2, 3].map((i) => mentionGreeting({ ...base, prefixHelp: null, pick: () => i })),
    );
    expect(texts.size).toBe(4);
  });
});

describe('stripBotMention', () => {
  it('returns the text after a leading mention', () => {
    expect(stripBotMention(`<@${BOT}> help`, BOT)).toBe('help');
    expect(stripBotMention(`<@!${BOT}>`, BOT)).toBe('');
  });

  it('ignores other mentions and mentions later in the message', () => {
    expect(stripBotMention(`<@${MEMBER}> help`, BOT)).toBeNull();
    expect(stripBotMention(`hi <@${BOT}>`, BOT)).toBeNull();
  });
});

describe('defineBotConfig persona', () => {
  it('defaults to no title, mention replies on, Jakarta time', () => {
    expect(defineBotConfig({ id: 'x', displayName: 'X' }).persona).toMatchObject({
      ownerTitle: null,
      respondToMention: true,
      timeZone: JAKARTA,
    });
  });

  it('rejects an unknown time zone at startup', () => {
    expect(() =>
      defineBotConfig({ id: 'x', displayName: 'X', persona: { timeZone: 'Mars/Base' } }),
    ).toThrow(/time zone/);
  });
});
