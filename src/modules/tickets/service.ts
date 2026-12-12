import type { Ticket, TicketsRepository } from './repository.js';

/** A reservation whose thread was not made within this time is treated as abandoned. */
export const PENDING_TIMEOUT_MS = 60_000;
const THREAD_NAME_MAX = 100;

/** "🎫 0012 · Rin": the number keeps threads sorted and easy to refer to. */
export function threadName(number: number, displayName: string): string {
  return `🎫 ${String(number).padStart(4, '0')} · ${displayName}`.slice(0, THREAD_NAME_MAX);
}

/** The member who opened a ticket, and staff, may close it or add people to it. */
export const canManage = (ticket: Ticket, userId: string, isStaff: boolean): boolean =>
  isStaff || ticket.openerId === userId;

export type Reservation =
  /** A new ticket: make its thread, then `attach` it (or `cancel` on failure). */
  | { kind: 'new'; ticket: Ticket }
  /** The member already has this open ticket. */
  | { kind: 'existing'; ticket: Ticket & { threadId: string } }
  /** Their ticket is being made right now (double click). */
  | { kind: 'busy' };

/** Ticket rules without discord.js: one open ticket per member, numbered per guild. */
export class TicketsService {
  constructor(
    private readonly repo: TicketsRepository,
    private readonly now: () => number = Date.now,
  ) {}

  reserve(guildId: string, openerId: string): Reservation {
    const created = this.repo.insertOpen(guildId, openerId, this.now());
    if (created) return { kind: 'new', ticket: created };
    const open = this.repo.openFor(guildId, openerId);
    if (!open) return { kind: 'busy' };
    if (open.threadId !== null)
      return { kind: 'existing', ticket: { ...open, threadId: open.threadId } };
    if (this.now() - open.createdAt < PENDING_TIMEOUT_MS) return { kind: 'busy' };
    // The bot stopped while making the thread: forget it and start over.
    this.repo.remove(open.id);
    const retry = this.repo.insertOpen(guildId, openerId, this.now());
    return retry ? { kind: 'new', ticket: retry } : { kind: 'busy' };
  }

  attach(ticket: Ticket, threadId: string): void {
    this.repo.setThread(ticket.id, threadId);
  }

  cancel(ticket: Ticket): void {
    this.repo.remove(ticket.id);
  }

  /** False when it was already closed (two clicks at once). `closedBy` null = the thread vanished. */
  close(ticket: Ticket, closedBy: string | null): boolean {
    return this.repo.close(ticket.id, this.now(), closedBy);
  }
}
