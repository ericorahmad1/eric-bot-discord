import { addressFor, selfRef, type GuildConfig, type ModuleContext } from '#core';
import {
  ChannelType,
  DiscordAPIError,
  PermissionFlagsBits,
  RESTJSONErrorCodes,
  ThreadAutoArchiveDuration,
  type GuildBasedChannel,
  type GuildMember,
  type ThreadChannel,
} from 'discord.js';
import { TicketsRepository, type Ticket } from './repository.js';
import { canManage, TicketsService, threadName } from './service.js';
import type { TicketsSettings } from './settings.js';
import { openingMessage } from './views.js';

/** What the bot needs in the ticket channel to post the panel and run tickets. */
export const CHANNEL_PERMISSIONS = [
  PermissionFlagsBits.ViewChannel,
  PermissionFlagsBits.SendMessages,
  PermissionFlagsBits.EmbedLinks,
  PermissionFlagsBits.CreatePrivateThreads,
  PermissionFlagsBits.SendMessagesInThreads,
  PermissionFlagsBits.ManageThreads,
];

export const repoOf = (ctx: ModuleContext) => new TicketsRepository(ctx.db);
export const serviceOf = (ctx: ModuleContext) => new TicketsService(repoOf(ctx));

export function missingPermissions(channel: GuildBasedChannel): bigint[] {
  const me = channel.guild.members.me;
  const granted = me ? channel.permissionsFor(me) : null;
  return CHANNEL_PERMISSIONS.filter((p) => !granted?.has(p));
}

/** The role pinged in new tickets: the module's own setting, else the mod role from /setup. */
export function staffRoleOf(
  ctx: ModuleContext,
  guildConfig: Pick<GuildConfig, 'guildId' | 'modRoleId'>,
): string | null {
  return ctx.settings<TicketsSettings>(guildConfig.guildId).staffRoleId ?? guildConfig.modRoleId;
}

/** Mods and up, or members with the staff role. */
export const isStaff = (member: GuildMember, staffRoleId: string | null, isMod: boolean) =>
  isMod || (staffRoleId !== null && member.roles.cache.has(staffRoleId));

async function fetchThread(ctx: ModuleContext, threadId: string): Promise<ThreadChannel | null> {
  try {
    const channel = await ctx.client.channels.fetch(threadId);
    return channel?.isThread() ? channel : null;
  } catch (error) {
    if (error instanceof DiscordAPIError && error.code === RESTJSONErrorCodes.UnknownChannel)
      return null;
    throw error;
  }
}

export type OpenResult =
  { ok: true; threadId: string; existed: boolean } | { ok: false; message: string };

/**
 * Opens a ticket for the member: a private thread in the ticket channel with
 * them and the staff role in it. A member with an open ticket is sent back to it.
 */
export async function openTicket(
  ctx: ModuleContext,
  member: GuildMember,
  guildConfig: GuildConfig,
  reason: string | null,
): Promise<OpenResult> {
  const guild = member.guild;
  const me = selfRef(ctx.botConfig.persona, true);
  const fail = (message: string): OpenResult => ({ ok: false, message });
  const { channelId } = ctx.settings<TicketsSettings>(guild.id);
  const channel = channelId ? guild.channels.cache.get(channelId) : null;
  if (channel?.type !== ChannelType.GuildText) {
    return fail('Tiket belum diatur di server ini. Minta admin menjalankan `/tiket channel`.');
  }
  if (missingPermissions(channel).length > 0) {
    ctx.logger.warn({ guildId: guild.id, channelId }, 'tickets: missing permissions');
    return fail(`${me} tidak bisa membuat tiket sekarang. Tolong kabari admin server.`);
  }

  const service = serviceOf(ctx);
  let reservation = service.reserve(guild.id, member.id);
  if (reservation.kind === 'existing') {
    const thread = await fetchThread(ctx, reservation.ticket.threadId);
    if (thread && !(thread.archived && thread.locked)) {
      // Auto-archived after a quiet week: bring it back instead of making another.
      if (thread.archived) {
        await thread.setArchived(false, 'Dibuka lagi oleh pemiliknya').catch(() => undefined);
      }
      return { ok: true, threadId: thread.id, existed: true };
    }
    // Deleted, or locked by staff by hand: that ticket is over.
    service.close(reservation.ticket, null);
    reservation = service.reserve(guild.id, member.id);
  }
  if (reservation.kind !== 'new') return fail('Tiketmu sedang dibuat. Tunggu sebentar.');

  const ticket = reservation.ticket;
  let thread: ThreadChannel | null = null;
  try {
    thread = await channel.threads.create({
      name: threadName(ticket.number, member.displayName),
      type: ChannelType.PrivateThread,
      invitable: false,
      autoArchiveDuration: ThreadAutoArchiveDuration.OneWeek,
      reason: `Tiket #${ticket.number} dari ${member.user.username}`,
    });
    service.attach(ticket, thread.id);
    await thread.members.add(member.id);
    const addressAs = addressFor(member, ctx.env.OWNER_IDS, ctx.botConfig.persona);
    await thread.send(
      openingMessage(
        ctx.botConfig,
        ticket,
        { id: member.id, addressAs },
        staffRoleOf(ctx, guildConfig),
        reason,
      ),
    );
    return { ok: true, threadId: thread.id, existed: false };
  } catch (error) {
    ctx.logger.warn({ err: error, guildId: guild.id }, 'tickets: could not open a ticket');
    service.cancel(ticket);
    await thread?.delete('Tiket gagal dibuat').catch(() => undefined);
    return fail(`${me} gagal membuat tiket. Coba lagi sebentar lagi, atau kabari admin server.`);
  }
}

export type CloseCheck = { ok: true; ticket: Ticket } | { ok: false; message: string };

/** Whether the member may close (or add people to) the ticket in this thread. */
export function checkManage(
  ctx: ModuleContext,
  channel: { id: string; isThread(): boolean } | null,
  member: GuildMember,
  staff: boolean,
): CloseCheck {
  const ticket = channel?.isThread() ? repoOf(ctx).byThread(channel.id) : null;
  if (!ticket) return { ok: false, message: 'Jalankan perintah ini di dalam thread tiket.' };
  if (ticket.status === 'closed') return { ok: false, message: 'Tiket ini sudah ditutup.' };
  if (!canManage(ticket, member.id, staff)) {
    return { ok: false, message: 'Hanya pembuat tiket dan staff yang bisa melakukan ini.' };
  }
  return { ok: true, ticket };
}

/** Locks and archives a closed ticket's thread, so only staff can read and reopen it. */
export async function archive(ctx: ModuleContext, thread: ThreadChannel, ticket: Ticket) {
  await thread
    .edit({ locked: true, archived: true, reason: `Tiket #${ticket.number} ditutup` })
    .catch((error: unknown) => {
      ctx.logger.warn({ err: error, threadId: thread.id }, 'tickets: could not archive');
    });
}
