export type AuditType =
  | 'message.deleted'
  | 'message.edited'
  | 'message.bulkDeleted'
  | 'member.joined'
  | 'member.left'
  | 'member.rolesChanged'
  | 'member.nicknameChanged'
  | 'voice.joined'
  | 'voice.left'
  | 'voice.moved'
  | 'role.created'
  | 'role.deleted'
  | 'role.updated'
  | 'channel.created'
  | 'channel.deleted'
  | 'channel.updated'
  | 'ban.added'
  | 'ban.removed'
  | 'moderation.warn'
  | 'moderation.timeout'
  | 'moderation.untimeout'
  | 'moderation.kick'
  | 'moderation.ban'
  | 'moderation.warningRevoked'
  | 'moderation.purged'
  | 'management.roleAdded'
  | 'management.roleRemoved'
  | 'management.channelLocked'
  | 'management.channelUnlocked'
  | 'management.slowmode'
  | 'management.announced'
  | 'command.denied';

export type AuditData = Record<string, string | number | boolean | null | string[]>;

export interface AuditEntry {
  guildId: string;
  type: AuditType;
  /** Who did it, when known. */
  actorId?: string | null;
  /** Who or what it happened to (user id, or role/channel id for structure events). */
  targetId?: string | null;
  channelId?: string | null;
  data?: AuditData;
}

export interface StoredAuditEntry extends AuditEntry {
  id: number;
  createdAt: number;
  data: AuditData;
}

/** Keys of `data` that hold message text. Removed when content storage is off. */
export const CONTENT_KEYS = ['content', 'before', 'after'] as const;
