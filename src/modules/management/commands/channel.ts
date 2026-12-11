import { defineCommand, successEmbed, warningEmbed, type CommandContext } from '#core';
import {
  ChannelType,
  PermissionFlagsBits,
  type CategoryChannel,
  type GuildMember,
  type NonThreadGuildBasedChannel,
  type Role,
} from 'discord.js';
import {
  BOT_FLAGS,
  alreadyClosed,
  lockFlags,
  setAll,
  snapshot,
  type OverwriteSnapshot,
} from '../lock.js';
import { LockRepository } from '../repository.js';
import { auditReason, botCan, cannot, fail, reasonOption } from './shared.js';

type Lockable = Exclude<NonThreadGuildBasedChannel, CategoryChannel>;

const options = [
  {
    name: 'channel',
    description: 'Channel-nya (kosongkan untuk channel ini)',
    type: 'channel',
  },
  reasonOption,
] as const;

/** The picked channel (or the current one), if the bot can change its permissions. */
async function lockable(
  ctx: CommandContext,
): Promise<{ channel: Lockable; me: GuildMember } | null> {
  const picked = ctx.options.getChannel('channel') ?? ctx.channel;
  const me = ctx.guild.members.me;
  if (!picked || picked.isThread() || picked.type === ChannelType.GuildCategory) {
    await fail(ctx, 'Pilih channel teks, forum, atau voice (bukan thread atau kategori).');
    return null;
  }
  if (
    !me ||
    !botCan(ctx, picked, [PermissionFlagsBits.ManageChannels, PermissionFlagsBits.ManageRoles])
  ) {
    await fail(
      ctx,
      cannot(
        ctx,
        `mengubah izin <#${picked.id}>. Beri role bot izin Manage Channels dan Manage Roles di channel itu.`,
      ),
    );
    return null;
  }
  return { channel: picked, me };
}

/** Puts back the permissions an overwrite had before the lock. */
async function restore(
  channel: Lockable,
  target: Role | GuildMember,
  saved: OverwriteSnapshot,
  reason: string,
): Promise<void> {
  await channel.permissionOverwrites.edit(target, saved.flags, { reason });
  if (saved.existed) return;
  const overwrite = channel.permissionOverwrites.cache.get(target.id);
  if (overwrite && overwrite.allow.bitfield === 0n && overwrite.deny.bitfield === 0n) {
    await overwrite.delete(reason);
  }
}

async function lock(ctx: CommandContext): Promise<void> {
  const found = await lockable(ctx);
  if (!found) return;
  const { channel, me } = found;
  const repository = new LockRepository(ctx.module.db);
  if (repository.get(ctx.guild.id, channel.id)) {
    await fail(ctx, `<#${channel.id}> sudah dikunci. Pakai \`/channel unlock\` untuk membukanya.`);
    return;
  }
  const flags = lockFlags(channel.isVoiceBased());
  const everyoneRole = ctx.guild.roles.everyone;
  const saved = {
    everyone: snapshot(channel.permissionOverwrites.cache.get(everyoneRole.id), flags),
    bot: snapshot(channel.permissionOverwrites.cache.get(me.id), BOT_FLAGS),
  };
  if (alreadyClosed(saved.everyone, flags)) {
    await fail(
      ctx,
      `Member memang sudah tidak bisa menulis di <#${channel.id}> (diatur di izin channel).`,
    );
    return;
  }

  const reason = ctx.options.getString('alasan');
  const logReason = auditReason(ctx, reason);
  try {
    await channel.permissionOverwrites.edit(me, setAll(BOT_FLAGS, true), { reason: logReason });
    await channel.permissionOverwrites.edit(everyoneRole, setAll(flags, false), {
      reason: logReason,
    });
  } catch (error) {
    await restore(channel, me, saved.bot, logReason).catch(() => undefined);
    ctx.logger.warn({ err: error, channelId: channel.id }, 'channel lock failed');
    await fail(
      ctx,
      cannot(
        ctx,
        `mengunci <#${channel.id}>. Pastikan role bot punya izin Manage Channels dan Manage Roles di sana.`,
      ),
    );
    return;
  }
  repository.save({
    guildId: ctx.guild.id,
    channelId: channel.id,
    snapshot: saved,
    lockedBy: ctx.user.id,
    reason,
    lockedAt: Date.now(),
  });
  ctx.module.bus.emit('management.channelLock', {
    guildId: ctx.guild.id,
    channelId: channel.id,
    locked: true,
    moderatorId: ctx.user.id,
    reason,
  });

  const reasonLine = `Alasan: ${reason ?? '_tidak ada_'}`;
  if (channel.id !== ctx.channel?.id && channel.isTextBased()) {
    await channel
      .send({ embeds: [warningEmbed(`🔒 Channel ini dikunci sementara.\n${reasonLine}`)] })
      .catch(() => undefined);
  }
  await ctx.reply({
    embeds: [
      successEmbed(
        `🔒 <#${channel.id}> dikunci. Member tidak bisa menulis di sana.\n${reasonLine}`,
      ),
    ],
  });
}

async function unlock(ctx: CommandContext): Promise<void> {
  const found = await lockable(ctx);
  if (!found) return;
  const { channel, me } = found;
  const repository = new LockRepository(ctx.module.db);
  const saved = repository.get(ctx.guild.id, channel.id);
  if (!saved) {
    await fail(
      ctx,
      `<#${channel.id}> tidak dikunci lewat bot. Kalau memang ingin membukanya, ubah izin channel di pengaturan Discord.`,
    );
    return;
  }
  const reason = ctx.options.getString('alasan');
  const logReason = auditReason(ctx, reason);
  await restore(channel, ctx.guild.roles.everyone, saved.snapshot.everyone, logReason);
  await restore(channel, me, saved.snapshot.bot, logReason);
  repository.delete(ctx.guild.id, channel.id);
  ctx.module.bus.emit('management.channelLock', {
    guildId: ctx.guild.id,
    channelId: channel.id,
    locked: false,
    moderatorId: ctx.user.id,
    reason,
  });
  if (channel.id !== ctx.channel?.id && channel.isTextBased()) {
    await channel
      .send({ embeds: [successEmbed('🔓 Channel ini sudah dibuka lagi.')] })
      .catch(() => undefined);
  }
  await ctx.reply({
    embeds: [successEmbed(`🔓 <#${channel.id}> dibuka lagi. Izinnya kembali seperti semula.`)],
  });
}

export const channelCommand = defineCommand({
  name: 'channel',
  description: 'Kunci atau buka channel',
  access: 'mod',
  subcommands: [
    {
      name: 'lock',
      description: 'Kunci channel: member tidak bisa menulis (voice: tidak bisa masuk)',
      options,
      execute: lock,
    },
    {
      name: 'unlock',
      description: 'Buka channel yang dikunci lewat bot',
      options,
      execute: unlock,
    },
  ],
});
