import type { ModuleContext } from '#core';
import {
  ChannelType,
  PermissionFlagsBits,
  type Guild,
  type GuildMember,
  type VoiceBasedChannel,
} from 'discord.js';
import { TempVoiceRepository } from './repository.js';
import { CreateGuard, renderName, SWEEP_GRACE_MS } from './service.js';
import type { TempVoiceSettings } from './settings.js';

/** What the bot needs in the hub's category to make and fill channels. */
export const HUB_PERMISSIONS = [
  PermissionFlagsBits.ViewChannel,
  PermissionFlagsBits.ManageChannels,
  PermissionFlagsBits.MoveMembers,
  PermissionFlagsBits.Connect,
];

const guards = new WeakMap<ModuleContext, CreateGuard>();
const guardFor = (ctx: ModuleContext) => {
  let guard = guards.get(ctx);
  if (!guard) guards.set(ctx, (guard = new CreateGuard()));
  return guard;
};

export const repoOf = (ctx: ModuleContext) => new TempVoiceRepository(ctx.db);

/** No people left: only bots, or nobody. */
export const isEmpty = (channel: VoiceBasedChannel) =>
  channel.members.filter((m) => !m.user.bot).size === 0;

/** Whether the bot may make channels from this hub; lists what is missing otherwise. */
export function missingHubPermissions(guild: Guild, hub: VoiceBasedChannel): bigint[] {
  const me = guild.members.me;
  const granted = me ? hub.permissionsFor(me) : null;
  return HUB_PERMISSIONS.filter((p) => !granted?.has(p));
}

/**
 * A member joined the hub: move them into their own channel, making one
 * (next to the hub, with the category's permissions) unless they already
 * own one.
 */
export async function onHubJoin(ctx: ModuleContext, member: GuildMember, hub: VoiceBasedChannel) {
  const guild = member.guild;
  const repo = repoOf(ctx);
  const owned = repo.byOwner(guild.id, member.id);
  const existing = owned ? guild.channels.cache.get(owned.channelId) : null;
  if (existing?.isVoiceBased()) {
    await member.voice.setChannel(existing).catch(() => undefined);
    return;
  }
  if (owned) repo.remove(owned.channelId);

  const key = `${guild.id}:${member.id}`;
  const guard = guardFor(ctx);
  if (!guard.tryStart(key)) return;
  try {
    const missing = missingHubPermissions(guild, hub);
    if (missing.length > 0) {
      ctx.logger.warn({ guildId: guild.id, hubId: hub.id }, 'tempvoice: missing permissions');
      return;
    }
    const settings = ctx.settings<TempVoiceSettings>(guild.id);
    const channel = await guild.channels.create({
      name: renderName(settings.nameTemplate, member.displayName),
      type: ChannelType.GuildVoice,
      parent: hub.parentId,
      userLimit: settings.defaultLimit,
      bitrate: hub.bitrate,
      reason: `Voice sementara untuk ${member.user.username}`,
    });
    repo.add({
      channelId: channel.id,
      guildId: guild.id,
      ownerId: member.id,
      createdAt: Date.now(),
    });
    // Same permissions as the category, plus the owner may always come back in.
    if (hub.parent) await channel.lockPermissions().catch(() => undefined);
    await channel.permissionOverwrites
      .edit(member.id, { ViewChannel: true, Connect: true })
      .catch(() => undefined);
    try {
      await member.voice.setChannel(channel);
    } catch {
      // They left the hub before the move: nobody needs the channel.
      repo.remove(channel.id);
      await channel.delete('Pemiliknya sudah keluar').catch(() => undefined);
    }
  } catch (error) {
    ctx.logger.warn({ err: error, guildId: guild.id }, 'tempvoice: could not make a channel');
  } finally {
    guard.finish(key);
  }
}

/** Deletes a temp channel once no person is left in it. */
export async function removeIfEmpty(ctx: ModuleContext, channel: VoiceBasedChannel) {
  const repo = repoOf(ctx);
  if (!repo.get(channel.id) || !isEmpty(channel)) return;
  repo.remove(channel.id);
  await channel.delete('Voice sementara kosong').catch((error: unknown) => {
    ctx.logger.warn({ err: error, channelId: channel.id }, 'tempvoice: could not delete');
  });
}

/** After a restart and every few minutes: forget deleted channels, delete empty ones. */
export async function sweep(ctx: ModuleContext, now: number = Date.now()) {
  const repo = repoOf(ctx);
  for (const temp of repo.all()) {
    if (!ctx.handlesGuild(temp.guildId)) continue;
    const guild = ctx.client.guilds.cache.get(temp.guildId);
    if (!guild) continue;
    const channel = guild.channels.cache.get(temp.channelId);
    if (!channel?.isVoiceBased()) {
      repo.remove(temp.channelId);
      continue;
    }
    if (now - temp.createdAt >= SWEEP_GRACE_MS) await removeIfEmpty(ctx, channel);
  }
}
