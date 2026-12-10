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
}

export type BotConfigInput = Pick<BotConfig, 'id' | 'displayName'> &
  Partial<Omit<BotConfig, 'id' | 'displayName' | 'prefix' | 'access'>> & {
    prefix?: Partial<BotConfig['prefix']>;
    access?: Partial<BotConfig['access']>;
  };

export function defineBotConfig(input: BotConfigInput): BotConfig {
  return {
    id: input.id,
    displayName: input.displayName,
    embedColor: input.embedColor ?? 0x5865f2,
    autoLeaveUnlistedGuilds: input.autoLeaveUnlistedGuilds ?? false,
    prefix: { default: '!', allowToggle: true, ...input.prefix },
    access: { trustDiscordPermissions: true, ...input.access },
    ephemeralPrefixReplyMs: input.ephemeralPrefixReplyMs ?? 15_000,
  };
}
