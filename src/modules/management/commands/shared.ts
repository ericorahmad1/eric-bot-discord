import { errorEmbed, selfRef, type CommandContext, type CommandOption } from '#core';
import type { GuildBasedChannel, PermissionResolvable } from 'discord.js';

export const reasonOption: CommandOption = {
  name: 'alasan',
  description: 'Alasan (tercatat di audit log)',
  type: 'string',
  maxLength: 500,
};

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

/** Whether the bot has every permission in that channel. */
export function botCan(
  ctx: CommandContext,
  channel: GuildBasedChannel,
  permissions: PermissionResolvable,
): boolean {
  const me = ctx.guild.members.me;
  return !!me && !!channel.permissionsFor(me)?.has(permissions);
}

/** Server owner or bot owner: the only people above every role check. */
export const isBoss = (ctx: CommandContext): boolean =>
  ctx.isOwner || ctx.user.id === ctx.guild.ownerId;
