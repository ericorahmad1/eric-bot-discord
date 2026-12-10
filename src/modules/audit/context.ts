import type { ModuleContext } from '#core';
import { AuditRecorder } from './recorder.js';
import { AuditRepository } from './repository.js';
import type { AuditSettings } from './settings.js';
import { auditEmbed } from './views.js';

const recorders = new WeakMap<ModuleContext, AuditRecorder>();

/** Content policy for a guild: the admin's choice, else the bot default (SPEC §4). */
export function storesContent(ctx: ModuleContext, guildId: string): boolean {
  return (
    ctx.settings<AuditSettings>(guildId).storeMessageContent ??
    ctx.botConfig.audit.storeMessageContent
  );
}

/** One recorder per module context, shared by all handlers (it holds the dedupe state). */
export function recorderFor(ctx: ModuleContext): AuditRecorder {
  const existing = recorders.get(ctx);
  if (existing) return existing;
  const recorder = new AuditRecorder({
    repository: new AuditRepository(ctx.db),
    now: Date.now,
    storeContent: (guildId) => storesContent(ctx, guildId),
    async post(entry, createdAt) {
      const channelId = ctx.guilds.get(entry.guildId)?.auditChannelId;
      if (!channelId) return;
      const channel = ctx.client.channels.cache.get(channelId);
      if (!channel?.isSendable()) return;
      await channel.send({ embeds: [auditEmbed(entry, createdAt)] });
    },
    onPostError(error, entry) {
      ctx.logger.warn(
        { err: error, guildId: entry.guildId, type: entry.type },
        'could not post to the audit channel',
      );
    },
  });
  recorders.set(ctx, recorder);
  return recorder;
}
