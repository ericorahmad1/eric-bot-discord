import type { Db } from '#core';
import { z } from 'zod';
import type { LoopMode, Track } from './track.js';

/** The 24/7 part of a guild's music state. */
export interface StayState {
  guildId: string;
  /** Stay in the home channel around the clock. */
  is247: boolean;
  /** The channel chosen with /join; the bot returns here after playing music elsewhere. */
  homeChannelId: string | null;
  /** Where /join was used; notices about the 24/7 connection go here. */
  textChannelId: string | null;
}

interface StateRow {
  guild_id: string;
  is_247: number;
  home_channel_id: string | null;
  text_channel_id: string | null;
}

const toState = (row: StateRow): StayState => ({
  guildId: row.guild_id,
  is247: row.is_247 === 1,
  homeChannelId: row.home_channel_id,
  textChannelId: row.text_channel_id,
});

export const DEFAULT_VOLUME = 80;

/** A track with who asked for it, as stored. */
export interface SavedItem {
  track: Track;
  requesterId: string;
}

/** What is needed to pick the music up again after a restart. */
export interface PlayerSnapshot {
  voiceChannelId: string;
  textChannelId: string | null;
  loop: LoopMode;
  current: SavedItem;
  positionMs: number;
  queue: SavedItem[];
}

const trackSchema = z.object({
  title: z.string(),
  url: z.string().regex(/^https?:\/\//),
  source: z.enum(['youtube', 'soundcloud', 'youtube-music']),
  durationMs: z.number().nullable(),
  author: z.string().nullable(),
  thumbnail: z.string().nullable(),
  live: z.boolean(),
});

const savedItemSchema = z.object({ track: trackSchema, requesterId: z.string() });

function parseJson<T>(schema: z.ZodType<T>, text: string): T | null {
  try {
    const parsed = schema.safeParse(JSON.parse(text));
    return parsed.success ? parsed.data : null;
  } catch {
    return null;
  }
}

interface PlaybackRow {
  voice_channel_id: string | null;
  text_channel_id: string | null;
  loop_mode: LoopMode;
  current_track: string | null;
  position_ms: number;
}

/** All SQL of the music module. */
export class MusicRepository {
  constructor(private readonly db: Db) {}

  get(guildId: string): StayState | null {
    const row = this.db
      .prepare<[string], StateRow>('SELECT * FROM music_state WHERE guild_id = ?')
      .get(guildId);
    return row ? toState(row) : null;
  }

  /** Guilds where the bot should be in its home channel. */
  stayingGuilds(): StayState[] {
    return this.db
      .prepare<[], StateRow>('SELECT * FROM music_state WHERE is_247 = 1')
      .all()
      .map(toState);
  }

  stay(guildId: string, homeChannelId: string, textChannelId: string | null, now: number): void {
    this.db
      .prepare(
        `INSERT INTO music_state (guild_id, is_247, home_channel_id, text_channel_id, updated_at)
         VALUES (?, 1, ?, ?, ?)
         ON CONFLICT (guild_id) DO UPDATE SET
           is_247 = 1,
           home_channel_id = excluded.home_channel_id,
           text_channel_id = COALESCE(excluded.text_channel_id, music_state.text_channel_id),
           updated_at = excluded.updated_at`,
      )
      .run(guildId, homeChannelId, textChannelId, now);
  }

  /** Someone moved the bot: the new channel becomes home. */
  moveHome(guildId: string, homeChannelId: string, now: number): void {
    this.db
      .prepare(
        'UPDATE music_state SET home_channel_id = ?, updated_at = ? WHERE guild_id = ? AND is_247 = 1',
      )
      .run(homeChannelId, now, guildId);
  }

  /** Playback volume in percent (default 80, SPEC §9). */
  volume(guildId: string): number {
    const row = this.db
      .prepare<[string], { volume: number }>('SELECT volume FROM music_state WHERE guild_id = ?')
      .get(guildId);
    return row?.volume ?? DEFAULT_VOLUME;
  }

  setVolume(guildId: string, volume: number, now: number): void {
    this.db
      .prepare(
        `INSERT INTO music_state (guild_id, volume, updated_at) VALUES (?, ?, ?)
         ON CONFLICT (guild_id) DO UPDATE SET volume = excluded.volume, updated_at = excluded.updated_at`,
      )
      .run(guildId, volume, now);
  }

  /** Saves the playing track, its position and the whole queue. */
  savePlayer(guildId: string, snapshot: PlayerSnapshot, now: number): void {
    const save = this.db.transaction(() => {
      this.db
        .prepare(
          `INSERT INTO music_state
             (guild_id, voice_channel_id, text_channel_id, loop_mode, current_track, position_ms, updated_at)
           VALUES (?, ?, ?, ?, ?, ?, ?)
           ON CONFLICT (guild_id) DO UPDATE SET
             voice_channel_id = excluded.voice_channel_id,
             text_channel_id = COALESCE(excluded.text_channel_id, music_state.text_channel_id),
             loop_mode = excluded.loop_mode,
             current_track = excluded.current_track,
             position_ms = excluded.position_ms,
             updated_at = excluded.updated_at`,
        )
        .run(
          guildId,
          snapshot.voiceChannelId,
          snapshot.textChannelId,
          snapshot.loop,
          JSON.stringify(snapshot.current),
          Math.max(0, Math.round(snapshot.positionMs)),
          now,
        );
      this.db.prepare('DELETE FROM music_queue WHERE guild_id = ?').run(guildId);
      const insert = this.db.prepare(
        'INSERT INTO music_queue (guild_id, position, track, requester_id, added_at) VALUES (?, ?, ?, ?, ?)',
      );
      snapshot.queue.forEach((item, position) => {
        insert.run(guildId, position, JSON.stringify(item.track), item.requesterId, now);
      });
    });
    save();
  }

  /** Cheap update while a track plays (every 15 seconds). */
  savePosition(guildId: string, positionMs: number, now: number): void {
    this.db
      .prepare(
        'UPDATE music_state SET position_ms = ?, updated_at = ? WHERE guild_id = ? AND current_track IS NOT NULL',
      )
      .run(Math.max(0, Math.round(positionMs)), now, guildId);
  }

  /** The saved player, or null when nothing was playing (or the data is unreadable). */
  loadPlayer(guildId: string): PlayerSnapshot | null {
    const row = this.db
      .prepare<[string], PlaybackRow>(
        'SELECT voice_channel_id, text_channel_id, loop_mode, current_track, position_ms FROM music_state WHERE guild_id = ?',
      )
      .get(guildId);
    if (!row?.current_track || !row.voice_channel_id) return null;
    const current = parseJson(savedItemSchema, row.current_track);
    if (!current) return null;
    const queue = this.db
      .prepare<[string], { track: string; requester_id: string }>(
        'SELECT track, requester_id FROM music_queue WHERE guild_id = ? ORDER BY position',
      )
      .all(guildId)
      .flatMap((r) => {
        const track = parseJson(trackSchema, r.track);
        return track ? [{ track, requesterId: r.requester_id }] : [];
      });
    return {
      voiceChannelId: row.voice_channel_id,
      textChannelId: row.text_channel_id,
      loop: row.loop_mode,
      current,
      positionMs: row.position_ms,
      queue,
    };
  }

  /** Guilds that were playing music when the bot stopped. */
  savedPlayers(): string[] {
    return this.db
      .prepare<[], { guild_id: string }>(
        'SELECT guild_id FROM music_state WHERE current_track IS NOT NULL',
      )
      .all()
      .map((row) => row.guild_id);
  }

  /** The music is over: nothing to pick up after a restart. */
  clearPlayer(guildId: string, now: number): void {
    const clear = this.db.transaction(() => {
      this.db
        .prepare(
          `UPDATE music_state SET current_track = NULL, position_ms = 0, voice_channel_id = NULL,
             loop_mode = 'off', updated_at = ? WHERE guild_id = ?`,
        )
        .run(now, guildId);
      this.db.prepare('DELETE FROM music_queue WHERE guild_id = ?').run(guildId);
    });
    clear();
  }

  /** Stops 24/7 and returns whether it was on. */
  stop(guildId: string, now: number): boolean {
    return (
      this.db
        .prepare(
          'UPDATE music_state SET is_247 = 0, updated_at = ? WHERE guild_id = ? AND is_247 = 1',
        )
        .run(now, guildId).changes > 0
    );
  }
}
