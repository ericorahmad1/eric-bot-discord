import { defineMigration } from '#core';

/**
 * SPEC §9 `tickets`, without `category` (one kind of ticket, rev 5.18) and
 * with a per-guild number. `thread_id` is null while the thread is being
 * made: the row reserves the number and the member's single open ticket.
 */
export default defineMigration({
  version: 1,
  name: 'create_tickets',
  up: `
    CREATE TABLE tickets (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      guild_id TEXT NOT NULL,
      number INTEGER NOT NULL,
      thread_id TEXT UNIQUE,
      opener_id TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open','closed')),
      created_at INTEGER NOT NULL,
      closed_at INTEGER,
      closed_by TEXT,
      UNIQUE (guild_id, number)
    );
    CREATE UNIQUE INDEX idx_tickets_one_open ON tickets(guild_id, opener_id) WHERE status = 'open';
  `,
});
