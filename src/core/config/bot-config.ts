import type { AccessLevel } from '../commands/types.js';
import type { AiMode } from '../database/guild-repository.js';
import { isValidTimeZone } from '../persona/persona.js';

/**
 * Everything that makes one bot behave differently from another lives here.
 * Shared code reads these values through `ctx.botConfig` and must never check
 * which bot it is running in (SPEC §17.3). New differences become new fields,
 * each with a safe default in `defineBotConfig`.
 */
export interface BotConfig {
  /** Short machine name, used for log fields and default database file names. */
  id: string;
  /** Name shown to users in embeds. */
  displayName: string;
  /** Accent color for embeds. */
  embedColor: number;
  /**
   * Leave any guild that is not listed in ALLOWED_GUILD_IDS (the dev guild is
   * always allowed). Only the production process acts on this.
   */
  autoLeaveUnlistedGuilds: boolean;
  prefix: {
    /** Prefix used when a guild has not chosen its own. */
    default: string;
    /** Whether guild admins may switch prefix commands off. */
    allowToggle: boolean;
  };
  access: {
    /**
     * When true, Discord permissions also grant access: Manage Server counts as
     * `admin` and Moderate Members counts as `mod`. When false, only owners and
     * the configured admin/mod roles do.
     */
    trustDiscordPermissions: boolean;
  };
  /** How long prefix replies marked "ephemeral" stay before being deleted. */
  ephemeralPrefixReplyMs: number;
  /** Audit log policy (SPEC §4). */
  audit: {
    /** Delete audit entries older than this. */
    retentionDays: number;
    /** Store the text of deleted/edited messages. Guild admins can override it with `/audit isi`. */
    storeMessageContent: boolean;
  };
  /** Music limits (SPEC §4). They apply to every guild of this bot. */
  music: {
    /** Tracks the queue may hold, the playing one included. */
    maxQueue: number;
    /** Tracks one member may have in the queue. */
    maxPerUser: number;
    /** Longer tracks are refused. Live streams are always refused. */
    maxTrackMinutes: number;
    /** A playlist link adds at most this many tracks. */
    playlistLimit: number;
    /**
     * Who may use /skip and /stop (and the ⏭️ ⏹️ buttons), SPEC §10.
     * `open`: everyone in the bot's voice channel. `dj-vote`: mods, the DJ role
     * and whoever asked for the playing track act at once; anyone else adds a
     * vote, which passes when more than half of the listeners agree (with 2 or
     * fewer listeners anyone acts at once).
     */
    skipRule: 'open' | 'dj-vote';
  };
  /** AI rules (SPEC §4, §11). */
  ai: {
    /**
     * Memory modes a guild may use. A guild whose stored `ai_mode` is not in
     * this list gets `defaultMode`, so `persistent` is only possible where it
     * is listed here (CLAUDE.md rule 8).
     */
    allowedModes: readonly AiMode[];
    defaultMode: AiMode;
    /** Wait between two questions of one member, per memory mode. */
    cooldownMs: Record<Exclude<AiMode, 'off'>, number>;
    /** Questions per member per day (the day follows `persona.timeZone`). */
    dailyUserLimit: number;
    /** Questions per guild per day; null = no guild limit. */
    dailyGuildLimit: number | null;
    /** Who may use /summary, and how many messages it reads at most. */
    summaryAccess: AccessLevel;
    summaryMaxMessages: number;
    /** Extra lines for the AI's instructions (personality, house rules). */
    personality: string | null;
  };
  /** How the bot talks to people. The bot's own name is `displayName`. */
  persona: {
    /** Word used for bot owners in replies (e.g. "Tuan"). null = their display name, like everyone else. */
    ownerTitle: string | null;
    /**
     * How the bot refers to itself ("saya", "Hamba"). Every user-facing
     * sentence in the first person uses `selfRef()` instead of a fixed word.
     */
    selfReference: string;
    /** Reply when mentioned: `@Bot help` runs a command, `@Bot` alone gets a greeting. */
    respondToMention: boolean;
    /** IANA time zone for time-of-day greetings. */
    timeZone: string;
    /**
     * Reply to slash commands while the process that should answer is down
     * (e.g. dev stopped, or prod rebuilding), instead of Discord's "The
     * application did not respond". Nothing can answer when no process runs.
     */
    maintenanceMessage: string;
  };
}

export type BotConfigInput = Pick<BotConfig, 'id' | 'displayName'> &
  Partial<
    Omit<
      BotConfig,
      'id' | 'displayName' | 'prefix' | 'access' | 'persona' | 'audit' | 'music' | 'ai'
    >
  > & {
    ai?: Partial<Omit<BotConfig['ai'], 'cooldownMs'>> & {
      cooldownMs?: Partial<BotConfig['ai']['cooldownMs']>;
    };
    audit?: Partial<BotConfig['audit']>;
    music?: Partial<BotConfig['music']>;
    prefix?: Partial<BotConfig['prefix']>;
    access?: Partial<BotConfig['access']>;
    persona?: Partial<BotConfig['persona']>;
  };

export function defineBotConfig(input: BotConfigInput): BotConfig {
  const persona = {
    ownerTitle: null,
    selfReference: 'saya',
    respondToMention: true,
    timeZone: 'Asia/Jakarta',
    maintenanceMessage: 'Bot sedang dalam perbaikan. Coba lagi sebentar lagi, ya.',
    ...input.persona,
  };
  const ai: BotConfig['ai'] = {
    allowedModes: ['off', 'stateless', 'short'],
    defaultMode: 'stateless',
    dailyUserLimit: 20,
    dailyGuildLimit: 300,
    summaryAccess: 'mod',
    summaryMaxMessages: 50,
    personality: null,
    ...input.ai,
    cooldownMs: { stateless: 30_000, short: 10_000, persistent: 5_000, ...input.ai?.cooldownMs },
  };
  if (!ai.allowedModes.includes(ai.defaultMode)) {
    throw new Error(`ai.defaultMode "${ai.defaultMode}" must be one of ai.allowedModes`);
  }
  if (!isValidTimeZone(persona.timeZone)) {
    throw new Error(`persona.timeZone "${persona.timeZone}" is not a valid IANA time zone`);
  }
  return {
    id: input.id,
    displayName: input.displayName,
    embedColor: input.embedColor ?? 0x5865f2,
    autoLeaveUnlistedGuilds: input.autoLeaveUnlistedGuilds ?? false,
    prefix: { default: '!', allowToggle: true, ...input.prefix },
    access: { trustDiscordPermissions: true, ...input.access },
    ephemeralPrefixReplyMs: input.ephemeralPrefixReplyMs ?? 15_000,
    audit: { retentionDays: 30, storeMessageContent: false, ...input.audit },
    music: {
      maxQueue: 100,
      maxPerUser: 20,
      maxTrackMinutes: 180,
      playlistLimit: 50,
      skipRule: 'open',
      ...input.music,
    },
    ai,
    persona,
  };
}
