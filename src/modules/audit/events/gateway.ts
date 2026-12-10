import { defineEvent, type AnyEventHandler, type ModuleContext } from '#core';
import { AuditLogEvent, type Guild } from 'discord.js';
import { recorderFor } from '../context.js';
import { roleKey } from '../recorder.js';
import type { AuditEntry } from '../types.js';

/**
 * Wait before checking whether the bot itself caused a ban/leave/bulk delete:
 * the gateway event can arrive before the moderation module reports its action.
 */
export const SETTLE_MS = 3_000;
const settle = () => new Promise<void>((resolve) => setTimeout(resolve, SETTLE_MS));

const record = (ctx: ModuleContext, entry: AuditEntry) => recorderFor(ctx).record(entry);

/** Who did it, from Discord's own audit log (needs View Audit Log; best effort). */
async function findExecutor(
  guild: Guild,
  type: AuditLogEvent.MemberBanAdd | AuditLogEvent.MemberBanRemove,
  targetId: string,
): Promise<{ actorId: string | null; reason: string | null }> {
  try {
    const logs = await guild.fetchAuditLogs({ type, limit: 5 });
    const entry = logs.entries.find(
      (candidate) =>
        candidate.targetId === targetId && Date.now() - candidate.createdTimestamp < 60_000,
    );
    return { actorId: entry?.executorId ?? null, reason: entry?.reason ?? null };
  } catch {
    return { actorId: null, reason: null };
  }
}

const messageDeleted = defineEvent('messageDelete', async (ctx, message) => {
  if (!message.guildId || message.author?.bot) return;
  await record(ctx, {
    guildId: message.guildId,
    type: 'message.deleted',
    targetId: message.author?.id ?? null,
    channelId: message.channelId,
    data: {
      content: message.content ?? null,
      partial: message.partial,
      attachments: [...message.attachments.values()].map((file) => file.name),
    },
  });
});

const messageEdited = defineEvent('messageUpdate', async (ctx, before, after) => {
  if (!after.guildId || after.author?.bot) return;
  // Link previews also fire updates; only real edits set editedTimestamp.
  if (after.editedTimestamp === null) return;
  if (!before.partial && before.content === after.content) return;
  await record(ctx, {
    guildId: after.guildId,
    type: 'message.edited',
    targetId: after.author?.id ?? null,
    channelId: after.channelId,
    data: {
      before: before.partial ? null : before.content,
      after: after.content ?? null,
      partial: before.partial,
      url: after.url,
    },
  });
});

const messagesBulkDeleted = defineEvent('messageDeleteBulk', async (ctx, messages, channel) => {
  await settle();
  if (recorderFor(ctx).recent.consume(`purge:${channel.id}`)) return;
  await record(ctx, {
    guildId: channel.guildId,
    type: 'message.bulkDeleted',
    channelId: channel.id,
    data: { count: messages.size },
  });
});

const memberJoined = defineEvent('guildMemberAdd', async (ctx, member) => {
  await record(ctx, {
    guildId: member.guild.id,
    type: 'member.joined',
    targetId: member.id,
    data: { username: member.user.username, accountCreatedAt: member.user.createdTimestamp },
  });
});

const memberLeft = defineEvent('guildMemberRemove', async (ctx, member) => {
  await settle();
  if (recorderFor(ctx).recent.consume(`left:${member.id}`)) return;
  await record(ctx, {
    guildId: member.guild.id,
    type: 'member.left',
    targetId: member.id,
    data: { username: member.user?.username ?? null },
  });
});

const memberUpdated = defineEvent('guildMemberUpdate', async (ctx, before, after) => {
  if (before.partial) return;
  if (before.nickname !== after.nickname) {
    await record(ctx, {
      guildId: after.guild.id,
      type: 'member.nicknameChanged',
      targetId: after.id,
      data: { from: before.nickname, to: after.nickname },
    });
  }
  const everyone = after.guild.id;
  const added = after.roles.cache.filter((r) => r.id !== everyone && !before.roles.cache.has(r.id));
  const removed = before.roles.cache.filter(
    (r) => r.id !== everyone && !after.roles.cache.has(r.id),
  );
  if (added.size + removed.size === 0) return;
  if (added.size + removed.size === 1) {
    // Maybe /role did it; that is logged with its moderator, so skip this copy.
    const roleId = [...added.keys(), ...removed.keys()][0]!;
    await settle();
    if (recorderFor(ctx).recent.consume(roleKey(after.id, roleId))) return;
  }
  await record(ctx, {
    guildId: after.guild.id,
    type: 'member.rolesChanged',
    targetId: after.id,
    data: { added: [...added.keys()], removed: [...removed.keys()] },
  });
});

const voiceChanged = defineEvent('voiceStateUpdate', async (ctx, before, after) => {
  if (before.channelId === after.channelId) return; // mute/deafen/stream changes
  const member = after.member ?? before.member;
  if (!member || member.user.bot) return;
  const base = { guildId: after.guild.id, targetId: member.id };
  if (!before.channelId && after.channelId) {
    await record(ctx, { ...base, type: 'voice.joined', channelId: after.channelId });
  } else if (before.channelId && !after.channelId) {
    await record(ctx, { ...base, type: 'voice.left', channelId: before.channelId });
  } else {
    await record(ctx, {
      ...base,
      type: 'voice.moved',
      channelId: after.channelId,
      data: { from: before.channelId },
    });
  }
});

const roleCreated = defineEvent('roleCreate', async (ctx, role) => {
  await record(ctx, {
    guildId: role.guild.id,
    type: 'role.created',
    targetId: role.id,
    data: { name: role.name },
  });
});

const roleDeleted = defineEvent('roleDelete', async (ctx, role) => {
  await record(ctx, {
    guildId: role.guild.id,
    type: 'role.deleted',
    targetId: role.id,
    data: { name: role.name },
  });
});

const roleUpdated = defineEvent('roleUpdate', async (ctx, before, after) => {
  const renamed = before.name !== after.name;
  const permissionsChanged = before.permissions.bitfield !== after.permissions.bitfield;
  if (!renamed && !permissionsChanged) return; // position/color changes are noise
  await record(ctx, {
    guildId: after.guild.id,
    type: 'role.updated',
    targetId: after.id,
    data: { from: before.name, to: after.name, permissionsChanged },
  });
});

const channelCreated = defineEvent('channelCreate', async (ctx, channel) => {
  await record(ctx, {
    guildId: channel.guild.id,
    type: 'channel.created',
    channelId: channel.id,
    data: { name: channel.name },
  });
});

const channelDeleted = defineEvent('channelDelete', async (ctx, channel) => {
  if (channel.isDMBased()) return;
  await record(ctx, {
    guildId: channel.guild.id,
    type: 'channel.deleted',
    channelId: channel.id,
    data: { name: channel.name },
  });
});

const channelUpdated = defineEvent('channelUpdate', async (ctx, before, after) => {
  if (after.isDMBased() || before.isDMBased() || before.name === after.name) return;
  await record(ctx, {
    guildId: after.guild.id,
    type: 'channel.updated',
    channelId: after.id,
    data: { from: before.name, to: after.name },
  });
});

const banAdded = defineEvent('guildBanAdd', async (ctx, ban) => {
  await settle();
  if (recorderFor(ctx).recent.consume(`ban:${ban.user.id}`)) return;
  const { actorId, reason } = await findExecutor(
    ban.guild,
    AuditLogEvent.MemberBanAdd,
    ban.user.id,
  );
  await record(ctx, {
    guildId: ban.guild.id,
    type: 'ban.added',
    actorId,
    targetId: ban.user.id,
    data: { username: ban.user.username, reason: ban.reason ?? reason },
  });
});

const banRemoved = defineEvent('guildBanRemove', async (ctx, ban) => {
  const { actorId } = await findExecutor(ban.guild, AuditLogEvent.MemberBanRemove, ban.user.id);
  await record(ctx, {
    guildId: ban.guild.id,
    type: 'ban.removed',
    actorId,
    targetId: ban.user.id,
    data: { username: ban.user.username },
  });
});

export const gatewayEvents: AnyEventHandler[] = [
  messageDeleted,
  messageEdited,
  messagesBulkDeleted,
  memberJoined,
  memberLeft,
  memberUpdated,
  voiceChanged,
  roleCreated,
  roleDeleted,
  roleUpdated,
  channelCreated,
  channelDeleted,
  channelUpdated,
  banAdded,
  banRemoved,
];
