import { defineCommand, successEmbed, type CommandContext } from '#core';
import { PermissionFlagsBits } from 'discord.js';
import { checkRole, isStaffRole, roleProblemText } from '../checks.js';
import { auditReason, fail, isBoss, reasonOption } from './shared.js';

const options = (verb: string) =>
  [
    { name: 'user', description: `Member yang ${verb}`, type: 'user', required: true },
    { name: 'role', description: 'Role-nya', type: 'role', required: true },
    reasonOption,
  ] as const;

async function change(ctx: CommandContext, action: 'add' | 'remove'): Promise<void> {
  const user = ctx.options.getUser('user', true);
  const member = ctx.options.getMember('user');
  const role = ctx.options.getRole('role', true);
  const reason = ctx.options.getString('alasan');
  const problem = checkRole({
    guildId: ctx.guild.id,
    roleId: role.id,
    roleManaged: role.managed,
    rolePosition: role.position,
    roleIsStaff: isStaffRole(role.permissions),
    botTopRole: ctx.guild.members.me?.roles.highest.position ?? 0,
    actorId: ctx.user.id,
    actorTopRole: ctx.member.roles.highest.position,
    actorIsBoss: isBoss(ctx),
    targetId: user.id,
    targetTopRole: member ? member.roles.highest.position : null,
  });
  if (problem || !member) {
    await fail(ctx, roleProblemText(problem ?? 'not-member', ctx.botConfig.persona));
    return;
  }

  const has = member.roles.cache.has(role.id);
  if (action === 'add' && has) {
    await fail(ctx, `<@${user.id}> sudah punya role <@&${role.id}>.`);
    return;
  }
  if (action === 'remove' && !has) {
    await fail(ctx, `<@${user.id}> tidak punya role <@&${role.id}>.`);
    return;
  }

  if (action === 'add') await member.roles.add(role, auditReason(ctx, reason));
  else await member.roles.remove(role, auditReason(ctx, reason));
  ctx.module.bus.emit('management.roleChanged', {
    guildId: ctx.guild.id,
    action,
    targetId: user.id,
    roleId: role.id,
    moderatorId: ctx.user.id,
    reason,
  });
  const text =
    action === 'add'
      ? `<@${user.id}> sekarang punya role <@&${role.id}>.`
      : `Role <@&${role.id}> dicabut dari <@${user.id}>.`;
  await ctx.reply({ embeds: [successEmbed(`${text}\nAlasan: ${reason ?? '_tidak ada_'}`)] });
}

export const roleCommand = defineCommand({
  name: 'role',
  description: 'Beri atau cabut role seorang member',
  access: 'admin',
  botPermissions: [PermissionFlagsBits.ManageRoles],
  subcommands: [
    {
      name: 'add',
      description: 'Beri role ke member',
      options: options('diberi role'),
      execute: (ctx) => change(ctx, 'add'),
    },
    {
      name: 'remove',
      description: 'Cabut role dari member',
      options: options('dicabut role-nya'),
      execute: (ctx) => change(ctx, 'remove'),
    },
  ],
});
