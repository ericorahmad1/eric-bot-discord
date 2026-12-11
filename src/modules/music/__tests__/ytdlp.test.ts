import { describe, expect, it, vi } from 'vitest';
import { ffmpegArgs } from '../ffmpeg.js';
import { classifyError, YtDlp, YtDlpError, type Runner } from '../ytdlp.js';

const logger = { info: vi.fn(), warn: vi.fn(), debug: vi.fn(), error: vi.fn() };

const full = (id: string, extra: Record<string, unknown> = {}) =>
  JSON.stringify({
    id,
    title: `Song ${id}`,
    duration: 242.5,
    webpage_url: `https://www.youtube.com/watch?v=${id}`,
    url: `https://rr1.googlevideo.com/videoplayback?id=${id}`,
    uploader: 'Artist',
    thumbnail: 'https://i.ytimg.com/x.jpg',
    is_live: false,
    live_status: 'not_live',
    http_headers: { 'User-Agent': 'UA', Accept: '*/*' },
    ...extra,
  });

const flat = (id: string) =>
  JSON.stringify({
    _type: 'url',
    id,
    title: `Song ${id}`,
    duration: 200,
    url: `https://www.youtube.com/watch?v=${id}`,
    channel: 'Channel',
  });

function setup(stdout: string | Error) {
  const calls: string[][] = [];
  const runner: Runner = (_bin, args) => {
    calls.push([...args]);
    return stdout instanceof Error
      ? Promise.reject(stdout)
      : Promise.resolve({ stdout, stderr: '' });
  };
  const ytdlp = new YtDlp('yt-dlp', logger as never, runner, () => 1_000);
  return { ytdlp, calls };
}

describe('YtDlp', () => {
  it('searches with the stream already picked, and ends options with --', async () => {
    const { ytdlp, calls } = setup(`${full('a')}\n`);
    const found = await ytdlp.lookup(
      { kind: 'search', query: '-rf song', sources: ['youtube'] },
      1,
      'youtube',
    );
    const args = calls[0]!;
    expect(args).toEqual(expect.arrayContaining(['--js-runtimes', 'node', '-f', 'bestaudio/best']));
    expect(args.slice(-2)).toEqual(['--', 'ytsearch1:-rf song']);
    expect(found).toEqual([
      {
        track: {
          title: 'Song a',
          url: 'https://www.youtube.com/watch?v=a',
          source: 'youtube',
          durationMs: 242_500,
          author: 'Artist',
          thumbnail: 'https://i.ytimg.com/x.jpg',
          live: false,
        },
        stream: {
          url: 'https://rr1.googlevideo.com/videoplayback?id=a',
          headers: { 'User-Agent': 'UA', Accept: '*/*' },
          info: full('a'),
          resolvedAt: 1_000,
        },
      },
    ]);
  });

  it('takes one YouTube Music result', async () => {
    const { ytdlp, calls } = setup(full('m'));
    await ytdlp.lookup({ kind: 'search', query: 'x', sources: ['youtube-music'] });
    expect(calls[0]).toEqual(expect.arrayContaining(['-I', '1']));
    expect(calls[0]!.at(-1)).toBe('https://music.youtube.com/search?q=x#songs');
  });

  it('reads playlists flat, up to the limit, without streams', async () => {
    const { ytdlp, calls } = setup([flat('a'), 'noise', flat('b'), '{broken'].join('\n'));
    const found = await ytdlp.lookup(
      {
        kind: 'url',
        url: 'https://www.youtube.com/playlist?list=PL',
        source: 'youtube',
        playlist: true,
      },
      50,
    );
    expect(calls[0]).toEqual(
      expect.arrayContaining(['--flat-playlist', '--no-playlist', '-I', '1:50']),
    );
    expect(found.map((r) => [r.track.url, r.track.author, r.stream])).toEqual([
      ['https://www.youtube.com/watch?v=a', 'Channel', null],
      ['https://www.youtube.com/watch?v=b', 'Channel', null],
    ]);
  });

  it('lets ffmpeg read HLS streams itself', async () => {
    const { ytdlp } = setup(full('sc', { protocol: 'm3u8_native' }));
    const [found] = await ytdlp.lookup({ kind: 'search', query: 'x', sources: ['soundcloud'] });
    expect(found?.stream?.info).toBeNull();
  });

  it('marks live streams', async () => {
    const { ytdlp } = setup(full('l', { is_live: true, duration: null }));
    const [found] = await ytdlp.lookup({ kind: 'search', query: 'x', sources: ['youtube'] });
    expect(found?.track).toMatchObject({ live: true, durationMs: null });
  });

  it('gets a fresh stream for a queued track and keeps its source', async () => {
    const { ytdlp, calls } = setup(full('a'));
    const found = await ytdlp.stream({
      title: 'old',
      url: 'https://www.youtube.com/watch?v=a',
      source: 'youtube-music',
      durationMs: null,
      author: null,
      thumbnail: null,
      live: false,
    });
    expect(calls[0]!.slice(-3)).toEqual([
      '--no-playlist',
      '--',
      'https://www.youtube.com/watch?v=a',
    ]);
    expect(found.track).toMatchObject({ title: 'Song a', source: 'youtube-music' });
    expect(found.stream.url).toContain('googlevideo');
  });

  it('fails a stream lookup that returns nothing', async () => {
    const { ytdlp } = setup('');
    await expect(
      ytdlp.stream({
        title: 't',
        url: 'https://soundcloud.com/a/b',
        source: 'soundcloud',
        durationMs: null,
        author: null,
        thumbnail: null,
        live: false,
      }),
    ).rejects.toMatchObject({ kind: 'unavailable' });
  });

  it('reports a missing program', async () => {
    const { ytdlp } = setup(Object.assign(new Error('spawn yt-dlp ENOENT'), { code: 'ENOENT' }));
    await expect(
      ytdlp.lookup({ kind: 'search', query: 'x', sources: ['youtube'] }),
    ).rejects.toMatchObject({ kind: 'missing' });
  });
});

describe('classifyError', () => {
  const failed = (stderr: string) => Object.assign(new Error('exit 1'), { code: 1, stderr });

  it.each([
    ["ERROR: [youtube] a: Sign in to confirm you're not a bot.", 'blocked'],
    ['ERROR: [youtube] a: Video unavailable', 'unavailable'],
    ['ERROR: [youtube] a: Private video', 'unavailable'],
    ['ERROR: something else', 'failed'],
  ])('%s → %s', (stderr, kind) => {
    const error = classifyError(failed(stderr));
    expect(error).toBeInstanceOf(YtDlpError);
    expect(error.kind).toBe(kind);
  });

  it('reports a timeout', () => {
    expect(classifyError(Object.assign(new Error('x'), { killed: true })).message).toBe(
      'yt-dlp timed out',
    );
  });
});

describe('ffmpegArgs', () => {
  const stream = {
    url: 'https://rr1.googlevideo.com/videoplayback',
    headers: { 'User-Agent': 'UA', Accept: '*/*', 'X-Bad': 'a\r\nInjected: 1' },
    info: null,
    resolvedAt: 0,
  };

  it('sends the headers, reconnects, and writes Ogg/Opus', () => {
    const args = ffmpegArgs(stream, { startMs: 0, volume: 80 });
    expect(args).toEqual(expect.arrayContaining(['-user_agent', 'UA']));
    expect(args[args.indexOf('-headers') + 1]).toBe('Accept: */*\r\n');
    expect(args.join(' ')).not.toContain('Injected');
    expect(args).not.toContain('-ss');
    expect(args[args.indexOf('-af') + 1]).toBe('volume=0.80');
    expect(args.slice(-3)).toEqual(['-f', 'ogg', 'pipe:1']);
    expect(args.indexOf('-reconnect')).toBeLessThan(args.indexOf('-i'));
  });

  it('reads yt-dlp from stdin and skips the start after the input', () => {
    const args = ffmpegArgs({ ...stream, info: '{}' }, { startMs: 5_000, volume: 100 });
    expect(args).not.toContain('-user_agent');
    expect(args).not.toContain('-reconnect');
    expect(args.slice(args.indexOf('-i'), args.indexOf('-i') + 4)).toEqual([
      '-i',
      'pipe:0',
      '-ss',
      '5.000',
    ]);
  });

  it('starts later in the track before opening the input', () => {
    const args = ffmpegArgs(stream, { startMs: 61_500, volume: 100 });
    expect(args[args.indexOf('-ss') + 1]).toBe('61.500');
    expect(args.indexOf('-ss')).toBeLessThan(args.indexOf('-i'));
  });
});
