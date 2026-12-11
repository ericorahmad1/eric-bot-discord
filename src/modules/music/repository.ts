import type { Db } from '#core';

/** The 24/7 part of a guild's music state. Playback columns are used from phase E3b on. */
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
