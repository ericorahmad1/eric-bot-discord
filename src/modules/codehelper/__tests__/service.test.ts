import { createFakeClock } from '#core/testing';
import { describe, expect, it } from 'vitest';
import { longestCodeBlock, SUGGEST_COOLDOWN_MS, SuggestCooldown, threadTitle } from '../service.js';

const code = (lines: number, language = '') =>
  '```' +
  language +
  '\n' +
  Array.from({ length: lines }, (_, i) => `line ${i}`).join('\n') +
  '\n```';

describe('longestCodeBlock', () => {
  it('finds the longest fenced block and its language', () => {
    expect(longestCodeBlock(`lihat ini\n${code(3, 'py')}\ndan\n${code(30, 'ts')}`)).toEqual({
      language: 'ts',
      lines: 30,
    });
  });

  it('ignores inline code and unclosed fences', () => {
    expect(longestCodeBlock('pakai `npm i` saja')).toBeNull();
    expect(longestCodeBlock('```js\nconst a = 1;\nconst b = 2;')).toBeNull();
  });

  it('counts an empty block as zero lines', () => {
    expect(longestCodeBlock('```\n```')).toEqual({ language: '', lines: 0 });
  });
});

describe('threadTitle', () => {
  it('uses the first line before the code', () => {
    const content = `\n  Kenapa error di loop ini?  \nTolong cek\n${code(30)}`;
    expect(threadTitle(content, longestCodeBlock(content), 'Rin')).toBe(
      '💻 Kenapa error di loop ini?',
    );
  });

  it('falls back to the language and author, and stays within 100 characters', () => {
    const content = code(30, 'python');
    expect(threadTitle(content, longestCodeBlock(content), 'Rin')).toBe('💻 Kode python dari Rin');
    expect(threadTitle(code(30), null, 'Rin')).toBe('💻 Kode dari Rin');
    expect(threadTitle(`${'x'.repeat(300)}\n${code(30)}`, null, 'Rin')).toHaveLength(100);
  });
});

describe('SuggestCooldown', () => {
  it('allows one suggestion per member per channel per cooldown', () => {
    const clock = createFakeClock();
    const cooldown = new SuggestCooldown(clock.now);
    expect(cooldown.take('c1', 'rin')).toBe(true);
    expect(cooldown.take('c1', 'rin')).toBe(false);
    expect(cooldown.take('c2', 'rin')).toBe(true);
    expect(cooldown.take('c1', 'budi')).toBe(true);
    clock.advance(SUGGEST_COOLDOWN_MS);
    expect(cooldown.take('c1', 'rin')).toBe(true);
  });
});
