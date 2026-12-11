import { describe, expect, it } from 'vitest';
import { parseWhen, splitWhen } from '../when.js';

// 2026-01-01 07:00 in Jakarta (UTC+7).
const NOW = Date.UTC(2026, 0, 1, 0, 0);
const JKT = 'Asia/Jakarta';
const MIN = 60_000;

const at = (text: string, zone = JKT) => {
  const result = parseWhen(text, NOW, zone);
  return result.ok ? new Date(result.at).toISOString() : result.reason;
};

describe('parseWhen', () => {
  it('reads durations with units', () => {
    expect(parseWhen('10m', NOW, JKT)).toEqual({ ok: true, at: NOW + 10 * MIN });
    expect(parseWhen('1j30m', NOW, JKT)).toEqual({ ok: true, at: NOW + 90 * MIN });
    expect(parseWhen('1j 30m', NOW, JKT)).toEqual({ ok: true, at: NOW + 90 * MIN });
    expect(parseWhen('3 hari', NOW, JKT)).toEqual({ ok: true, at: NOW + 3 * 1440 * MIN });
    expect(parseWhen('2 JAM', NOW, JKT)).toEqual({ ok: true, at: NOW + 120 * MIN });
  });

  it('rejects durations that are too short, too long or without units', () => {
    expect(at('30s')).toBe('too-soon');
    expect(at('400 hari')).toBe('too-far');
    expect(at('10m 2')).toBe('format');
    expect(at('9')).toBe('format');
    expect(at('')).toBe('format');
    expect(at('nanti')).toBe('format');
  });

  it('reads a time today, or tomorrow once it has passed', () => {
    expect(at('21:00')).toBe('2026-01-01T14:00:00.000Z');
    expect(at('21.30')).toBe('2026-01-01T14:30:00.000Z');
    expect(at('jam 9')).toBe('2026-01-01T02:00:00.000Z');
    expect(at('pukul 7.30')).toBe('2026-01-01T00:30:00.000Z');
    expect(at('06:00')).toBe('2026-01-01T23:00:00.000Z');
    expect(at('25:00')).toBe('format');
    expect(at('10:75')).toBe('format');
  });

  it('reads day words, with 09:00 when no time is given', () => {
    expect(at('besok')).toBe('2026-01-02T02:00:00.000Z');
    expect(at('besok 08:00')).toBe('2026-01-02T01:00:00.000Z');
    expect(at('besok jam 8')).toBe('2026-01-02T01:00:00.000Z');
    expect(at('lusa 19.30')).toBe('2026-01-03T12:30:00.000Z');
    expect(at('hari ini 21:00')).toBe('2026-01-01T14:00:00.000Z');
    expect(at('hari ini 06:00')).toBe('past');
  });

  it('reads dates, moving to next year when the year is left out', () => {
    expect(at('25/12')).toBe('2026-12-25T02:00:00.000Z');
    expect(at('25-12 08:00')).toBe('2026-12-25T01:00:00.000Z');
    expect(at('1/1')).toBe('2026-01-01T02:00:00.000Z');
    expect(at('1/1 06:00')).toBe('2026-12-31T23:00:00.000Z');
    expect(at('1/2/2026 10:00')).toBe('2026-02-01T03:00:00.000Z');
    expect(at('1/2/26')).toBe('2026-02-01T02:00:00.000Z');
    expect(at('31/12/2025 10:00')).toBe('past');
    expect(at('30/02')).toBe('format');
    expect(at('1/1/2028')).toBe('too-far');
  });

  it('follows the time zone, daylight saving included', () => {
    expect(at('21:00', 'UTC')).toBe('2026-01-01T21:00:00.000Z');
    expect(at('1/3 12:00', 'America/New_York')).toBe('2026-03-01T17:00:00.000Z');
    expect(at('10/3 12:00', 'America/New_York')).toBe('2026-03-10T16:00:00.000Z');
    expect(at('21:00', 'Not/AZone')).toBe('2026-01-01T14:00:00.000Z');
  });
});

describe('splitWhen', () => {
  const split = (text: string) => splitWhen(text, NOW, JKT);

  it('takes the longest leading words that read as a time', () => {
    expect(split('besok 09:00 minum obat')).toEqual({ when: 'besok 09:00', content: 'minum obat' });
    expect(split('besok jam 9 rapat')).toEqual({ when: 'besok jam 9', content: 'rapat' });
    expect(split('1j 30m angkat jemuran')).toEqual({ when: '1j 30m', content: 'angkat jemuran' });
    expect(split('25/12 08:00 natal')).toEqual({ when: '25/12 08:00', content: 'natal' });
  });

  it('does not eat numbers that belong to the message', () => {
    expect(split('10m 2 gelas air')).toEqual({ when: '10m', content: '2 gelas air' });
  });

  it('keeps a time that is out of range so the caller can explain it', () => {
    expect(split('30s halo')).toEqual({ when: '30s', content: 'halo' });
  });

  it('returns null when the text does not start with a time', () => {
    expect(split('minum obat')).toBeNull();
    expect(split('besok')).toBeNull();
  });
});
