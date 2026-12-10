import { describe, expect, it } from 'vitest';
import { describeDuration, parseDuration } from '../duration.js';

describe('parseDuration', () => {
  it.each([
    ['10m', 10 * 60_000],
    ['90', 90 * 60_000],
    ['2j', 2 * 3_600_000],
    ['2 jam', 2 * 3_600_000],
    ['1h30m', 90 * 60_000],
    ['1d', 86_400_000],
    ['3 hari', 3 * 86_400_000],
    ['45s', 45_000],
  ])('%s', (text, ms) => {
    expect(parseDuration(text)).toBe(ms);
  });

  it('can treat a bare number as seconds', () => {
    expect(parseDuration('30', 's')).toBe(30_000);
    expect(parseDuration('2m', 's')).toBe(120_000);
  });

  it.each(['', 'abc', '10x', 'm10', '1.5h'])('rejects %j', (text) => {
    expect(parseDuration(text)).toBeNull();
  });
});

describe('describeDuration', () => {
  it('writes Indonesian units', () => {
    expect(describeDuration(90 * 60_000)).toBe('1 jam 30 menit');
    expect(describeDuration(86_400_000 + 5_000)).toBe('1 hari 5 detik');
    expect(describeDuration(0)).toBe('0 detik');
  });
});
