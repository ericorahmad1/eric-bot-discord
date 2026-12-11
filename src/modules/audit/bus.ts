import { ACCESS_LABEL, type AccessLevel, type ModuleContext } from '#core';
import { recorderFor } from './context.js';
import { roleKey } from './recorder.js';
import type { AuditData } from './types.js';

/** Listens to other modules' events. Works even when those modules are absent. */
export function subscribeToBus(ctx: ModuleContext): void {
  const recorder = recorderFor(ctx);

  ctx.bus.on('moderation.action', async (event) => {
    if (!ctx.isEnabled(event.guildId)) return;
    // The gateway will report the same ban/leave; remember it so it is logged once.
    if (event.action === 'ban') recorder.recent.mark(`ban:${event.targetId}`);
    if (event.action === 'ban' || event.action === 'kick') {
      recorder.recent.mark(`left:${event.targetId}`);
    }
    const data: AuditData = { reason: event.reason };
    if (event.durationMs !== undefined) data.durationMs = event.durationMs;
    if (event.warningId !== undefined) data.warningId = event.warningId;
    await recorder.record({
      guildId: event.guildId,
      type: `moderation.${event.action}`,
      actorId: event.moderatorId,
      targetId: event.targetId,
      data,
    });
  });

  ctx.bus.on('moderation.warningRevoked', async (event) => {
    if (!ctx.isEnabled(event.guildId)) return;
    await recorder.record({
      guildId: event.guildId,
      type: 'moderation.warningRevoked',
      actorId: event.moderatorId,
      targetId: event.targetId,
      data: { warningId: event.warningId },
    });
  });

  ctx.bus.on('moderation.purged', async (event) => {
    if (!ctx.isEnabled(event.guildId)) return;
    recorder.recent.mark(`purge:${event.channelId}`);
    await recorder.record({
      guildId: event.guildId,
      type: 'moderation.purged',
      actorId: event.moderatorId,
      targetId: event.targetId,
      channelId: event.channelId,
      data: { count: event.count },
    });
  });

  ctx.bus.on('management.roleChanged', async (event) => {
    if (!ctx.isEnabled(event.guildId)) return;
    // The gateway reports the same role change; log it once, with who did it.
    recorder.recent.mark(roleKey(event.targetId, event.roleId));
    await recorder.record({
      guildId: event.guildId,
      type: event.action === 'add' ? 'management.roleAdded' : 'management.roleRemoved',
      actorId: event.moderatorId,
      targetId: event.targetId,
      data: { roleId: event.roleId, reason: event.reason },
    });
  });

  ctx.bus.on('management.channelLock', async (event) => {
    if (!ctx.isEnabled(event.guildId)) return;
    await recorder.record({
      guildId: event.guildId,
      type: event.locked ? 'management.channelLocked' : 'management.channelUnlocked',
      actorId: event.moderatorId,
      channelId: event.channelId,
      data: { reason: event.reason },
    });
  });

  ctx.bus.on('management.slowmode', async (event) => {
    if (!ctx.isEnabled(event.guildId)) return;
    await recorder.record({
      guildId: event.guildId,
      type: 'management.slowmode',
      actorId: event.moderatorId,
      channelId: event.channelId,
      data: { seconds: event.seconds },
    });
  });

  ctx.bus.on('management.announced', async (event) => {
    if (!ctx.isEnabled(event.guildId)) return;
    await recorder.record({
      guildId: event.guildId,
      type: 'management.announced',
      actorId: event.moderatorId,
      channelId: event.channelId,
      data: { url: event.url, pingRoleId: event.pingRoleId },
    });
  });

  // QA #5: refused attempts are on record.
  ctx.bus.on('command.denied', async (event) => {
    if (event.reason !== 'access' || !ctx.isEnabled(event.guildId)) return;
    const required = event.detail ? ACCESS_LABEL[event.detail as AccessLevel] : undefined;
    await recorder.record({
      guildId: event.guildId,
      type: 'command.denied',
      targetId: event.userId,
      data: { command: event.command, required: required ?? null },
    });
  });
}
