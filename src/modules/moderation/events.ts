export type ModerationAction = 'warn' | 'timeout' | 'untimeout' | 'kick' | 'ban';

/** Events other modules (e.g. audit) can listen to. Moderation works without listeners. */
declare module '#core' {
  interface BusEvents {
    'moderation.action': {
      guildId: string;
      action: ModerationAction;
      targetId: string;
      moderatorId: string;
      reason: string | null;
      /** Timeout length. */
      durationMs?: number;
      warningId?: number;
    };
    'moderation.warningRevoked': {
      guildId: string;
      warningId: number;
      targetId: string;
      moderatorId: string;
    };
    'moderation.purged': {
      guildId: string;
      channelId: string;
      moderatorId: string;
      count: number;
      /** Only this user's messages were deleted. */
      targetId: string | null;
    };
  }
}
