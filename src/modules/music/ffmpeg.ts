import { spawn, type ChildProcessByStdio } from 'node:child_process';
import type { Readable, Writable } from 'node:stream';
import type { Stream } from './track.js';
import { FORMAT } from './ytdlp.js';

export interface FfmpegOptions {
  /** Where to start in the track (resuming, or applying a new volume). */
  startMs: number;
  /** Percent, 100 = unchanged. */
  volume: number;
}

/**
 * ffmpeg writes Ogg/Opus, which `@discordjs/voice` sends as-is: no Opus
 * library is needed in the bot. Input is either the link itself (HLS) or
 * yt-dlp's download on stdin (YouTube).
 */
export function ffmpegArgs(stream: Stream, options: FfmpegOptions): string[] {
  const args = ['-nostdin', '-hide_banner', '-loglevel', 'error'];
  const seek = options.startMs > 0 ? ['-ss', (options.startMs / 1000).toFixed(3)] : [];
  if (stream.info !== null) {
    // A pipe cannot seek, so ffmpeg skips the start after reading it (output-side -ss).
    args.push('-i', 'pipe:0', ...seek);
  } else {
    const extra: string[] = [];
    for (const [name, value] of Object.entries(stream.headers)) {
      if (/[\r\n]/.test(name) || /[\r\n]/.test(value)) continue;
      if (name.toLowerCase() === 'user-agent') args.push('-user_agent', value);
      else extra.push(`${name}: ${value}\r\n`);
    }
    if (extra.length > 0) args.push('-headers', extra.join(''));
    args.push('-reconnect', '1', '-reconnect_streamed', '1', '-reconnect_delay_max', '5');
    args.push(...seek, '-i', stream.url);
  }
  const gain = Math.max(0, options.volume) / 100;
  args.push(
    '-vn',
    '-af',
    `volume=${gain.toFixed(2)}`,
    '-c:a',
    'libopus',
    '-b:a',
    '128k',
    '-ar',
    '48000',
    '-ac',
    '2',
    '-f',
    'ogg',
    'pipe:1',
  );
  return args;
}

/** yt-dlp downloads the track described by the info JSON on stdin and writes it to stdout. */
export const DOWNLOAD_ARGS: readonly string[] = [
  '--no-warnings',
  '--quiet',
  '--no-progress',
  '-f',
  FORMAT,
  '--load-info-json',
  '-',
  '-o',
  '-',
];

export type AudioProcess = ChildProcessByStdio<Writable, Readable, Readable>;

export type Spawner = (bin: string, args: readonly string[]) => AudioProcess;

export const spawnProcess: Spawner = (bin, args) =>
  spawn(bin, [...args], { stdio: ['pipe', 'pipe', 'pipe'], windowsHide: true });

export interface AudioRun {
  /** Ogg/Opus for the voice connection. */
  output: Readable;
  ffmpeg: AudioProcess;
  /** yt-dlp feeding ffmpeg, when the track is downloaded through it. */
  downloader: AudioProcess | null;
}

export interface AudioPrograms {
  ffmpeg: string;
  ytdlp: string;
}

/** Starts ffmpeg (and yt-dlp in front of it when needed) for one track. */
export function openAudio(
  spawner: Spawner,
  programs: AudioPrograms,
  stream: Stream,
  options: FfmpegOptions,
): AudioRun {
  const ffmpeg = spawner(programs.ffmpeg, ffmpegArgs(stream, options));
  ffmpeg.stdin.on('error', () => undefined);
  ffmpeg.stdout.on('error', () => undefined);
  if (stream.info === null) {
    ffmpeg.stdin.end();
    return { output: ffmpeg.stdout, ffmpeg, downloader: null };
  }
  const downloader = spawner(programs.ytdlp, DOWNLOAD_ARGS);
  downloader.stdin.on('error', () => undefined);
  downloader.stdout.on('error', () => undefined);
  downloader.stdin.end(stream.info);
  downloader.stdout.pipe(ffmpeg.stdin);
  return { output: ffmpeg.stdout, ffmpeg, downloader };
}
