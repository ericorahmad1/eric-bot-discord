import type { SourceName } from './sources.js';

/** A song as the queue keeps it. */
export interface Track {
  title: string;
  /** Page link (YouTube/SoundCloud), used to fetch a fresh stream. */
  url: string;
  source: SourceName;
  durationMs: number | null;
  author: string | null;
  thumbnail: string | null;
  live: boolean;
}

/**
 * How to fetch a track's audio, found by yt-dlp. YouTube only serves its links
 * to yt-dlp itself, so `info` (yt-dlp's JSON for the track) is handed back to
 * yt-dlp to download; HLS streams (SoundCloud) are read by ffmpeg from `url`.
 * Both expire after a few hours.
 */
export interface Stream {
  url: string;
  /** Headers ffmpeg sends when it reads `url` itself. */
  headers: Readonly<Record<string, string>>;
  /** yt-dlp's info JSON; when set, yt-dlp downloads and pipes into ffmpeg. */
  info: string | null;
  resolvedAt: number;
}

export type LoopMode = 'off' | 'track' | 'queue';

export const LOOP_LABEL: Record<LoopMode, string> = {
  off: 'mati',
  track: 'lagu ini',
  queue: 'antrean',
};

export interface QueueItem {
  track: Track;
  requesterId: string;
  /** Resolved ahead of time (search results, or prefetch while the previous track plays). */
  stream: Stream | null;
}

/** 3:05, 1:02:03; "live" or "?" when unknown. */
export function formatDuration(ms: number | null, live = false): string {
  if (live) return 'live';
  if (ms === null || !Number.isFinite(ms) || ms < 0) return '?';
  const total = Math.floor(ms / 1000);
  const hours = Math.floor(total / 3600);
  const minutes = Math.floor((total % 3600) / 60);
  const seconds = String(total % 60).padStart(2, '0');
  return hours > 0
    ? `${hours}:${String(minutes).padStart(2, '0')}:${seconds}`
    : `${minutes}:${seconds}`;
}
