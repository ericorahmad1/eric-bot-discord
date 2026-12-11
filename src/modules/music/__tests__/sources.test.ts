import { describe, expect, it } from 'vitest';
import { formatDuration } from '../track.js';
import { parseLookup } from '../sources.js';
import { searchTarget } from '../ytdlp.js';

describe('parseLookup', () => {
  it('searches YouTube, then SoundCloud, without a prefix', () => {
    expect(parseLookup('Tulus Hati-Hati di Jalan')).toEqual({
      kind: 'search',
      query: 'Tulus Hati-Hati di Jalan',
      sources: ['youtube', 'soundcloud'],
    });
  });

  it.each([
    ['sc lofi beats', 'soundcloud', 'lofi beats'],
    ['SC  lofi beats', 'soundcloud', 'lofi beats'],
    ['yt Hindia Evaluasi', 'youtube', 'Hindia Evaluasi'],
    ['ytm Hindia Evaluasi', 'youtube-music', 'Hindia Evaluasi'],
  ])('reads the prefix in "%s"', (input, source, query) => {
    expect(parseLookup(input)).toEqual({ kind: 'search', query, sources: [source] });
  });

  it('treats a lone prefix word as the search itself', () => {
    expect(parseLookup('sc')).toMatchObject({ kind: 'search', query: 'sc' });
    expect(parseLookup('scary monsters')).toMatchObject({
      query: 'scary monsters',
      sources: ['youtube', 'soundcloud'],
    });
  });

  it('lets the sumber option win over a prefix', () => {
    expect(parseLookup('sc lofi', 'youtube')).toEqual({
      kind: 'search',
      query: 'lofi',
      sources: ['youtube'],
    });
    expect(parseLookup('lofi', 'soundcloud')).toMatchObject({ sources: ['soundcloud'] });
  });

  it.each([
    ['https://www.youtube.com/watch?v=abc', 'youtube', false],
    ['https://youtu.be/abc', 'youtube', false],
    ['<https://youtu.be/abc>', 'youtube', false],
    ['https://www.youtube.com/watch?v=abc&list=RDabc', 'youtube', false],
    ['https://www.youtube.com/playlist?list=PL1', 'youtube', true],
    ['https://music.youtube.com/watch?v=abc', 'youtube-music', false],
    ['https://music.youtube.com/playlist?list=OL1', 'youtube-music', true],
    ['https://soundcloud.com/artist/song', 'soundcloud', false],
    ['https://soundcloud.com/artist/sets/album', 'soundcloud', true],
    ['https://on.soundcloud.com/AbCd', 'soundcloud', false],
    ['sc https://soundcloud.com/artist/song', 'soundcloud', false],
  ])('recognises the link %s', (input, source, playlist) => {
    expect(parseLookup(input)).toMatchObject({ kind: 'url', source, playlist });
  });

  it.each([
    'https://example.com/song.mp3',
    'file:///etc/passwd',
    'ftp://youtube.com/x',
    'https://user:pass@youtube.com/watch?v=abc',
    'https://youtube.com:8443/watch?v=abc',
    'https://youtube.com.evil.example/watch?v=abc',
  ])('refuses %s', (input) => {
    expect(parseLookup(input)).toEqual({ kind: 'invalid', reason: 'link' });
  });

  it('refuses empty text', () => {
    expect(parseLookup('   ')).toEqual({ kind: 'invalid', reason: 'empty' });
  });
});

describe('searchTarget', () => {
  it('builds yt-dlp search targets', () => {
    expect(searchTarget('youtube', 'a b')).toBe('ytsearch1:a b');
    expect(searchTarget('soundcloud', 'a b')).toBe('scsearch1:a b');
    expect(searchTarget('youtube-music', 'a&b')).toBe(
      'https://music.youtube.com/search?q=a%26b#songs',
    );
  });
});

describe('formatDuration', () => {
  it.each([
    [0, '0:00'],
    [65_000, '1:05'],
    [3_723_000, '1:02:03'],
    [null, '?'],
  ])('%s → %s', (ms, text) => {
    expect(formatDuration(ms)).toBe(text);
  });

  it('shows live streams as live', () => {
    expect(formatDuration(null, true)).toBe('live');
  });
});
