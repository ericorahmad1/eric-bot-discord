import { describe, expect, it } from 'vitest';
import { formatDuration, parseDuration } from '../duration.js';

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

  it.each(['', 'abc', '10x', 'm10', '1.5h'])('rejects %j', (text) => {
    expect(parseDuration(text)).toBeNull();
  });
});

describe('formatDuration', () => {
  it('writes Indonesian units', () => {
    expect(formatDuration(90 * 60_000)).toBe('1 jam 30 menit');
    expect(formatDuration(86_400_000 + 5_000)).toBe('1 hari 5 detik');
    expect(formatDuration(0)).toBe('0 detik');
  });
});
