import type { ModuleContext } from '#core';
import {
  PermissionFlagsBits,
  type Guild,
  type GuildMember,
  type MessageCreateOptions,
  type PartialGuildMember,
} from 'discord.js';
import { checkAutoRole, isStaffRole } from './checks.js';
import type { WelcomeSettings } from './settings.js';
import { textFor, type MessageKind } from './template.js';
import { buildMessage, type MessageInput } from './views.js';

export function messageInput(member: GuildMember | PartialGuildMember): MessageInput {
  return {
    userId: member.id,
    name: member.displayName,
    server: member.guild.name,
    memberCount: member.guild.memberCount,
    avatarUrl: member.displayAvatarURL(),
    serverIconUrl: member.guild.iconURL(),
  };
}

export function messageFor(
  ctx: ModuleContext,
  kind: MessageKind,
  member: GuildMember | PartialGuildMember,
): MessageCreateOptions {
  const settings = ctx.settings<WelcomeSettings>(member.guild.id);
  return buildMessage(ctx.botConfig, kind, textFor(settings, kind), messageInput(member));
}

const CHANNEL_PERMISSIONS = [
  PermissionFlagsBits.ViewChannel,
  PermissionFlagsBits.SendMessages,
  PermissionFlagsBits.EmbedLinks,
];

/** Posts to the guild's welcome channel. Does nothing when none is set. */
export async function postToChannel(
  ctx: ModuleContext,
  guild: Guild,
  payload: MessageCreateOptions,
): Promise<void> {
  const channelId = ctx.guilds.get(guild.id)?.welcomeChannelId;
  if (!channelId) return;
  const channel = guild.channels.cache.get(channelId);
  const me = guild.members.me;
  if (!channel?.isTextBased() || !me || !channel.permissionsFor(me).has(CHANNEL_PERMISSIONS)) {
    ctx.logger.warn(
      { guildId: guild.id, channelId },
      'welcome channel is gone or the bot cannot post there',
    );
    return;
  }
  await channel.send(payload);
}

/** Sends the welcome DM. Members who closed their DMs are skipped quietly. */
export async function sendDm(ctx: ModuleContext, member: GuildMember): Promise<void> {
  try {
    await member.send(messageFor(ctx, 'dm', member));
  } catch (error) {
    ctx.logger.debug(
      { err: error, guildId: member.guild.id, userId: member.id },
      'welcome DM not delivered',
    );
  }
}

/**
 * Gives the auto-role to a human member who has passed membership screening.
 * The role is checked again every time, because it may have been moved,
 * given staff permissions or deleted since it was chosen.
 */
export async function giveAutoRole(ctx: ModuleContext, member: GuildMember): Promise<void> {
  const { autoRoleId } = ctx.settings<WelcomeSettings>(member.guild.id);
  if (!autoRoleId || member.user.bot || member.pending) return;
  if (member.roles.cache.has(autoRoleId)) return;
  const log = { guildId: member.guild.id, roleId: autoRoleId };
  const role = member.guild.roles.cache.get(autoRoleId);
  const me = member.guild.members.me;
  if (!role || !me) {
    ctx.logger.warn(log, 'auto-role no longer exists');
    return;
  }
  const problem = checkAutoRole({
    guildId: member.guild.id,
    roleId: role.id,
    managed: role.managed,
    position: role.position,
    isStaff: isStaffRole(role.permissions),
    botTopRole: me.roles.highest.position,
    actorTopRole: null,
  });
  if (problem || !me.permissions.has(PermissionFlagsBits.ManageRoles)) {
    ctx.logger.warn({ ...log, problem: problem ?? 'missing-manage-roles' }, 'auto-role skipped');
    return;
  }
  await member.roles.add(role, 'Auto-role (welcome)');
}
