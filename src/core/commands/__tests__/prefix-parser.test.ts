import { describe, expect, it } from 'vitest';
import { formatUsage, nextToken, parseArguments, parseInvocation } from '../prefix-parser.js';
import type { CommandOption } from '../types.js';

describe('parseInvocation', () => {
  it('splits name and rest', () => {
    expect(parseInvocation('!Play  never gonna', '!')).toEqual({
      name: 'play',
      rest: 'never gonna',
    });
  });
  it('ignores messages without the prefix', () => {
    expect(parseInvocation('hello', '!')).toBeNull();
    expect(parseInvocation('!', '!')).toBeNull();
  });
  it('supports multi-character prefixes', () => {
    expect(parseInvocation('eb help', 'eb')).toEqual({ name: 'help', rest: '' });
  });
});

describe('nextToken', () => {
  it('groups quoted words', () => {
    expect(nextToken('"two words" rest')).toEqual({ token: 'two words', rest: ' rest' });
  });
  it('returns null for empty input', () => {
    expect(nextToken('   ')).toBeNull();
  });
});

describe('parseArguments', () => {
  const options: CommandOption[] = [
    { name: 'user', description: 'u', type: 'user', required: true },
    { name: 'days', description: 'd', type: 'integer', minValue: 1, maxValue: 7 },
    { name: 'reason', description: 'r', type: 'string' },
  ];

  it('maps tokens to options and lets the last string swallow the rest', () => {
    const result = parseArguments('<@!123456789012345678> 3 spamming links again', options);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.args.get('user')).toEqual({ type: 'user', id: '123456789012345678' });
    expect(result.args.get('days')).toEqual({ type: 'integer', value: 3 });
    expect(result.args.get('reason')).toEqual({ type: 'string', value: 'spamming links again' });
  });

  it('accepts raw IDs for mentions', () => {
    const result = parseArguments('123456789012345678', options);
    expect(result.ok && result.args.get('user')).toEqual({
      type: 'user',
      id: '123456789012345678',
    });
  });

  it('reports missing required options', () => {
    expect(parseArguments('', options)).toEqual({ ok: false, error: '`user` wajib diisi' });
  });

  it('validates numbers and ranges', () => {
    // A non-number skips the optional `days` and becomes the reason instead.
    expect(parseArguments('123456789012345678 abc', options)).toMatchObject({ ok: true });
    expect(parseArguments('123456789012345678 9', options)).toEqual({
      ok: false,
      error: '`days` maksimal 7',
    });
    expect(parseArguments('123456789012345678 1.5', options)).toMatchObject({ ok: false });
  });

  it('rejects malformed mentions', () => {
    expect(parseArguments('@someone', options)).toMatchObject({ ok: false });
  });

  it('parses Indonesian and English booleans', () => {
    const flag: CommandOption[] = [
      { name: 'aktif', description: 'a', type: 'boolean', required: true },
    ];
    expect(parseArguments('ya', flag)).toMatchObject({ ok: true });
    expect(parseArguments('off', flag)).toMatchObject({ ok: true });
    expect(parseArguments('maybe', flag)).toMatchObject({ ok: false });
  });

  it('skips an optional number that does not match, leaving the token for the next option', () => {
    const ban: CommandOption[] = [
      { name: 'user', description: 'u', type: 'user', required: true },
      { name: 'days', description: 'd', type: 'integer', minValue: 0, maxValue: 7 },
      { name: 'reason', description: 'r', type: 'string' },
    ];
    const withDays = parseArguments('123456789012345678 3 spam links', ban);
    expect(withDays.ok && withDays.args.get('days')).toEqual({ type: 'integer', value: 3 });
    const without = parseArguments('123456789012345678 spam links', ban);
    expect(without.ok && without.args.has('days')).toBe(false);
    expect(without.ok && without.args.get('reason')).toEqual({
      type: 'string',
      value: 'spam links',
    });
  });

  it('rejects extra arguments when no string option swallows them', () => {
    const one: CommandOption[] = [{ name: 'n', description: 'n', type: 'integer' }];
    expect(parseArguments('1 2', one)).toMatchObject({ ok: false });
  });

  it('enforces string choices', () => {
    const choice: CommandOption[] = [
      { name: 'mode', description: 'm', type: 'string', choices: [{ name: 'A', value: 'a' }] },
      { name: 'x', description: 'x', type: 'integer' },
    ];
    expect(parseArguments('b', choice)).toMatchObject({ ok: false });
    expect(parseArguments('a 1', choice)).toMatchObject({ ok: true });
  });

  it('skips slash-only options, so an earlier free-text option takes the rest', () => {
    const play: CommandOption[] = [
      { name: 'lagu', description: 'l', type: 'string', required: true },
      {
        name: 'sumber',
        description: 's',
        type: 'string',
        slashOnly: true,
        choices: [{ name: 'YouTube', value: 'youtube' }],
      },
    ];
    const parsed = parseArguments('sc lofi beats', play);
    expect(parsed).toMatchObject({ ok: true });
    if (parsed.ok) {
      expect(parsed.args.get('lagu')).toEqual({ type: 'string', value: 'sc lofi beats' });
      expect(parsed.args.has('sumber')).toBe(false);
    }
    expect(formatUsage('!', 'play', play)).toBe('!play <lagu>');
  });
});

describe('formatUsage', () => {
  it('marks required and optional options', () => {
    expect(
      formatUsage('!', 'warn', [
        { name: 'user', description: '', type: 'user', required: true },
        { name: 'reason', description: '', type: 'string' },
      ]),
    ).toBe('!warn <user> [reason]');
  });
});
