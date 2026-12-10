import { errorEmbed, selfRef, type CommandContext, type CommandOption } from '#core';
import type { EmbedBuilder, GuildMember, User } from 'discord.js';
import { checkTarget, problemText, type TargetAction } from '../checks.js';

export const userOption = (description: string): CommandOption => ({
  name: 'user',
  description,
  type: 'user',
  required: true,
});

export const reasonOption = (required = false): CommandOption => ({
  name: 'alasan',
  description: 'Alasan (terlihat oleh user dan di audit log)',
  type: 'string',
  maxLength: 500,
  required,
});

export interface Target {
  user: User;
  member: GuildMember | null;
}

/**
 * Reads the `user` option and checks the role hierarchy. Replies with the
 * reason and returns null when the action is not allowed.
 */
export async function resolveTarget(
  ctx: CommandContext,
  action: TargetAction,
): Promise<Target | null> {
  const user = ctx.options.getUser('user', true);
  const member = ctx.options.getMember('user');
  const me = ctx.guild.members.me;
  const problem = checkTarget(action, {
    actorId: ctx.user.id,
    actorTopRole: ctx.member.roles.highest.position,
    actorIsBotOwner: ctx.isOwner,
    guildOwnerId: ctx.guild.ownerId,
    botId: ctx.client.user.id,
    botTopRole: me?.roles.highest.position ?? 0,
    ownerIds: ctx.module.env.OWNER_IDS,
    targetId: user.id,
    targetTopRole: member ? member.roles.highest.position : null,
  });
  if (problem) {
    await fail(ctx, problemText(problem, ctx.botConfig.persona));
    return null;
  }
  return { user, member };
}

/** "Hamba tidak bisa …" / "Saya tidak bisa …" in the bot's own voice. */
export function cannot(ctx: CommandContext, rest: string): string {
  return `${selfRef(ctx.botConfig.persona, true)} tidak bisa ${rest}`;
}

export async function fail(ctx: CommandContext, text: string): Promise<void> {
  await ctx.reply({ embeds: [errorEmbed(text)] }, { ephemeral: true });
}

/** Text stored in Discord's own audit log. */
export function auditReason(ctx: CommandContext, reason: string | null): string {
  return `${ctx.user.username}: ${reason ?? 'tanpa alasan'}`.slice(0, 512);
}

/** Best-effort DM; returns false when the user has DMs closed. */
export async function notify(user: User, embed: EmbedBuilder): Promise<boolean> {
  try {
    await user.send({ embeds: [embed] });
    return true;
  } catch {
    return false;
  }
}
