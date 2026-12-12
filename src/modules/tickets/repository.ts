import type { Db } from '#core';

export interface Ticket {
  id: number;
  guildId: string;
  number: number;
  /** Null while the thread is being made. */
  threadId: string | null;
  openerId: string;
  status: 'open' | 'closed';
  createdAt: number;
  closedAt: number | null;
  closedBy: string | null;
}

interface Row {
  id: number;
  guild_id: string;
  number: number;
  thread_id: string | null;
  opener_id: string;
  status: 'open' | 'closed';
  created_at: number;
  closed_at: number | null;
  closed_by: string | null;
}

const toTicket = (row: Row): Ticket => ({
  id: row.id,
  guildId: row.guild_id,
  number: row.number,
  threadId: row.thread_id,
  openerId: row.opener_id,
  status: row.status,
  createdAt: row.created_at,
  closedAt: row.closed_at,
  closedBy: row.closed_by,
});

/** All SQL of tickets. */
export class TicketsRepository {
  constructor(private readonly db: Db) {}

  /**
   * A new open ticket with the next number, or null when the member already
   * has one open (the partial unique index decides, so two clicks cannot both win).
   */
  insertOpen(guildId: string, openerId: string, createdAt: number): Ticket | null {
    const insert = this.db.transaction(() => {
      const open = this.openFor(guildId, openerId);
      if (open) return null;
      const { next } = this.db
        .prepare<[string], { next: number }>(
          'SELECT COALESCE(MAX(number), 0) + 1 AS next FROM tickets WHERE guild_id = ?',
        )
        .get(guildId)!;
      const { lastInsertRowid } = this.db
        .prepare(
          'INSERT INTO tickets (guild_id, number, opener_id, created_at) VALUES (?, ?, ?, ?)',
        )
        .run(guildId, next, openerId, createdAt);
      return this.byId(Number(lastInsertRowid));
    });
    return insert.immediate();
  }

  byId(id: number): Ticket | null {
    const row = this.db.prepare<[number], Row>('SELECT * FROM tickets WHERE id = ?').get(id);
    return row ? toTicket(row) : null;
  }

  byThread(threadId: string): Ticket | null {
    const row = this.db
      .prepare<[string], Row>('SELECT * FROM tickets WHERE thread_id = ?')
      .get(threadId);
    return row ? toTicket(row) : null;
  }

  openFor(guildId: string, openerId: string): Ticket | null {
    const row = this.db
      .prepare<[string, string], Row>(
        "SELECT * FROM tickets WHERE guild_id = ? AND opener_id = ? AND status = 'open'",
      )
      .get(guildId, openerId);
    return row ? toTicket(row) : null;
  }

  openInGuild(guildId: string): Ticket[] {
    return this.db
      .prepare<[string], Row>(
        "SELECT * FROM tickets WHERE guild_id = ? AND status = 'open' AND thread_id IS NOT NULL ORDER BY number",
      )
      .all(guildId)
      .map(toTicket);
  }

  setThread(id: number, threadId: string): void {
    this.db.prepare('UPDATE tickets SET thread_id = ? WHERE id = ?').run(threadId, id);
  }

  close(id: number, closedAt: number, closedBy: string | null): boolean {
    return (
      this.db
        .prepare(
          "UPDATE tickets SET status = 'closed', closed_at = ?, closed_by = ? WHERE id = ? AND status = 'open'",
        )
        .run(closedAt, closedBy, id).changes > 0
    );
  }

  /** Forgets a reservation whose thread was never made. */
  remove(id: number): void {
    this.db.prepare('DELETE FROM tickets WHERE id = ?').run(id);
  }
}
