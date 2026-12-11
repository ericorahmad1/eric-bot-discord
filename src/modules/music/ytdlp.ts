import { execFile } from 'node:child_process';
import type { Logger } from '#core';
import type { Lookup, SourceName } from './sources.js';
import type { Stream, Track } from './track.js';

/** A track found by yt-dlp; `stream` is set when yt-dlp already picked the audio. */
export interface Resolved {
  track: Track;
  stream: Stream | null;
}

export type YtDlpErrorKind = 'missing' | 'blocked' | 'unavailable' | 'failed';

export class YtDlpError extends Error {
  constructor(
    readonly kind: YtDlpErrorKind,
    message: string,
  ) {
    super(message);
    this.name = 'YtDlpError';
  }
}

export interface RunResult {
  stdout: string;
  stderr: string;
}

/** Runs a program; rejects with an error carrying `code` and `stderr` when it fails. */
export type Runner = (
  bin: string,
  args: readonly string[],
  timeoutMs: number,
) => Promise<RunResult>;

export const execRunner: Runner = (bin, args, timeoutMs) =>
  new Promise((resolve, reject) => {
    execFile(
      bin,
      [...args],
      { timeout: timeoutMs, maxBuffer: 8 * 1024 * 1024, windowsHide: true },
      (error, stdout, stderr) => {
        if (error) {
          const failure: Error & { stderr?: string } = error;
          failure.stderr = String(stderr);
          reject(failure);
        } else {
          resolve({ stdout: String(stdout), stderr: String(stderr) });
        }
      },
    );
  });

/** Best audio-only format, or the best format when a site has no audio-only one. */
export const FORMAT = 'bestaudio/best';

export const ytdlpTiming = {
  lookupMs: 60_000,
  streamMs: 45_000,
  updateMs: 120_000,
};

/** yt-dlp's full info JSON, one line per track (needed to hand the track back to yt-dlp). */
const TEMPLATE = '%()j';

const COMMON = [
  // yt-dlp ≥ 2025.11 needs a JavaScript runtime for YouTube; the container's Node is used.
  '--js-runtimes',
  'node',
  '--no-warnings',
  '--no-progress',
  '--socket-timeout',
  '15',
  '-f',
  FORMAT,
  '-O',
  TEMPLATE,
];

interface Entry {
  _type?: string;
  id?: string;
  title?: string;
  duration?: number | null;
  webpage_url?: string;
  url?: string;
  uploader?: string | null;
  channel?: string | null;
  thumbnail?: string | null;
  is_live?: boolean | null;
  live_status?: string | null;
  http_headers?: Record<string, string>;
  protocol?: string;
}

/** Allows a few yt-dlp processes at a time; each one costs CPU while it starts. */
class Limiter {
  private active = 0;
  private readonly waiting: (() => void)[] = [];

  constructor(private readonly max: number) {}

  async run<T>(task: () => Promise<T>): Promise<T> {
    if (this.active >= this.max) await new Promise<void>((done) => this.waiting.push(done));
    this.active += 1;
    try {
      return await task();
    } finally {
      this.active -= 1;
      this.waiting.shift()?.();
    }
  }
}

export function searchTarget(source: SourceName, query: string): string {
  switch (source) {
    case 'youtube':
      return `ytsearch1:${query}`;
    case 'soundcloud':
      return `scsearch1:${query}`;
    case 'youtube-music':
      return `https://music.youtube.com/search?q=${encodeURIComponent(query)}#songs`;
  }
}

export function classifyError(error: unknown): YtDlpError {
  const err = error as { code?: unknown; stderr?: unknown; killed?: boolean; message?: string };
  if (err.code === 'ENOENT') return new YtDlpError('missing', 'yt-dlp is not installed');
  const text = typeof err.stderr === 'string' && err.stderr ? err.stderr : (err.message ?? '');
  const line =
    text
      .split('\n')
      .find((l) => l.startsWith('ERROR:'))
      ?.slice(0, 300) ?? text.slice(0, 300);
  if (/sign in to confirm|not a bot|cookies/i.test(text)) return new YtDlpError('blocked', line);
  if (
    /unavailable|private|not available|removed|does not exist|404|copyright|members-only/i.test(
      text,
    )
  ) {
    return new YtDlpError('unavailable', line);
  }
  return new YtDlpError('failed', err.killed ? 'yt-dlp timed out' : line);
}

/** Wraps the yt-dlp program: searches, reads links and playlists, and finds the audio stream. */
export class YtDlp {
  private readonly limiter = new Limiter(2);

  constructor(
    private readonly bin: string,
    private readonly logger: Logger,
    private readonly run: Runner = execRunner,
    private readonly now: () => number = Date.now,
  ) {}

  /** Search results come with a stream; playlist entries get theirs when they are about to play. */
  async lookup(lookup: Extract<Lookup, { kind: 'url' }>, limit: number): Promise<Resolved[]>;
  async lookup(
    lookup: Extract<Lookup, { kind: 'search' }>,
    limit?: number,
    source?: SourceName,
  ): Promise<Resolved[]>;
  async lookup(
    lookup: Extract<Lookup, { kind: 'url' | 'search' }>,
    limit = 1,
    source?: SourceName,
  ): Promise<Resolved[]> {
    if (lookup.kind === 'url') {
      const args = ['--flat-playlist', '--no-playlist', '-I', `1:${limit}`];
      return this.call([...args, '--', lookup.url], lookup.source, ytdlpTiming.lookupMs);
    }
    const target = source ?? lookup.sources[0] ?? 'youtube';
    const args = target === 'youtube-music' ? ['-I', '1'] : [];
    return this.call(
      [...args, '--', searchTarget(target, lookup.query)],
      target,
      ytdlpTiming.lookupMs,
    );
  }

  /** Fresh stream link (and up-to-date details) for a track. */
  async stream(track: Track): Promise<{ track: Track; stream: Stream }> {
    const [found] = await this.call(
      ['--no-playlist', '--', track.url],
      track.source,
      ytdlpTiming.streamMs,
    );
    if (!found?.stream) throw new YtDlpError('unavailable', 'no audio stream');
    return { track: { ...found.track, source: track.source }, stream: found.stream };
  }

  async version(): Promise<string | null> {
    try {
      const { stdout } = await this.run(this.bin, ['--version'], 15_000);
      return stdout.trim() || null;
    } catch {
      return null;
    }
  }

  /** `yt-dlp -U`; works for the standalone binary in the Docker image. */
  async update(): Promise<void> {
    const before = await this.version();
    if (!before) {
      this.logger.warn({ bin: this.bin }, 'yt-dlp not found; music cannot play');
      return;
    }
    try {
      await this.run(this.bin, ['-U'], ytdlpTiming.updateMs);
    } catch (error) {
      this.logger.warn({ err: classifyError(error).message }, 'yt-dlp update failed');
      return;
    }
    const after = await this.version();
    if (after !== before) this.logger.info({ from: before, to: after }, 'yt-dlp updated');
    else this.logger.debug({ version: after }, 'yt-dlp is up to date');
  }

  private async call(args: string[], source: SourceName, timeoutMs: number): Promise<Resolved[]> {
    let stdout: string;
    try {
      ({ stdout } = await this.limiter.run(() =>
        this.run(this.bin, [...COMMON, ...args], timeoutMs),
      ));
    } catch (error) {
      throw classifyError(error);
    }
    const found: Resolved[] = [];
    for (const line of stdout.split('\n')) {
      if (!line.startsWith('{')) continue;
      try {
        const entry = this.toResolved(JSON.parse(line) as Entry, line, source);
        if (entry) found.push(entry);
      } catch {
        this.logger.debug({ line: line.slice(0, 200) }, 'unreadable yt-dlp line');
      }
    }
    return found;
  }

  private toResolved(entry: Entry, raw: string, source: SourceName): Resolved | null {
    const flat = entry._type === 'url';
    const page = entry.webpage_url ?? (flat ? entry.url : undefined);
    if (!page || !/^https?:\/\//.test(page)) return null;
    const track: Track = {
      title: entry.title?.trim() || page,
      url: page,
      source,
      durationMs:
        typeof entry.duration === 'number' && entry.duration > 0
          ? Math.round(entry.duration * 1000)
          : null,
      author: entry.uploader ?? entry.channel ?? null,
      thumbnail: entry.thumbnail ?? null,
      live: entry.is_live === true || entry.live_status === 'is_live',
    };
    const stream =
      !flat && entry.url && /^https?:\/\//.test(entry.url)
        ? {
            url: entry.url,
            headers: entry.http_headers ?? {},
            // HLS (SoundCloud) works best read by ffmpeg directly; the rest goes through yt-dlp.
            info: entry.protocol?.startsWith('m3u8') ? null : raw,
            resolvedAt: this.now(),
          }
        : null;
    return { track, stream };
  }
}
