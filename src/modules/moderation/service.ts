import type { ModerationRepository, Warning } from './repository.js';

export type RevokeResult = 'revoked' | 'not-found' | 'already-revoked';

/** Warning bookkeeping. No discord.js here. */
export class WarningService {
  constructor(
    private readonly repository: ModerationRepository,
    private readonly now: () => number = Date.now,
  ) {}

  warn(input: { guildId: string; userId: string; moderatorId: string; reason: string | null }): {
    id: number;
    activeCount: number;
  } {
    const id = this.repository.addWarning({ ...input, createdAt: this.now() });
    return { id, activeCount: this.repository.countActive(input.guildId, input.userId) };
  }

  list(guildId: string, userId: string, limit = 10): { warnings: Warning[]; activeCount: number } {
    return {
      warnings: this.repository.activeWarnings(guildId, userId, limit),
      activeCount: this.repository.countActive(guildId, userId),
    };
  }

  revoke(
    guildId: string,
    id: number,
    by: string,
  ): { result: RevokeResult; warning: Warning | null } {
    const warning = this.repository.getWarning(guildId, id);
    if (!warning) return { result: 'not-found', warning: null };
    if (warning.revokedAt !== null) return { result: 'already-revoked', warning };
    this.repository.revokeWarning(guildId, id, by, this.now());
    return { result: 'revoked', warning };
  }
}
