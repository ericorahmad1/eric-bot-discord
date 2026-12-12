# tickets (🎫 Tiket)

Help tickets as private threads: a member opens one from the panel button or
`/tiket buka`, and talks with staff in a thread only they and staff can see.
One kind of ticket, at most one open ticket per member (SPEC rev 5.18). Phase E5.

## Commands

| Command                    | Access        | Description                                                       |
| -------------------------- | ------------- | ----------------------------------------------------------------- |
| `/tiket buka [alasan]`     | everyone      | Open a ticket, or get a link back to the open one (cooldown 10 s) |
| `/tiket tutup [alasan]`    | opener, staff | In the ticket thread: close it (locked and archived)              |
| `/tiket tambah member`     | opener, staff | In the ticket thread: add a member who can see the ticket channel |
| `/tiket lihat`             | mod           | Channel, staff role, open tickets                                 |
| `/tiket channel [channel]` | admin         | Post the panel in a text channel; empty = off (panel removed)     |
| `/tiket staff [role]`      | admin         | Staff role; empty = the mod role from `/setup`                    |

"Staff" = mods and up (`ctx.canUse('mod')`) or members with the staff role.
Answers are ephemeral, except the close notice, which stays in the thread.

## Buttons

| Custom id            | Where                   | What it does                           |
| -------------------- | ----------------------- | -------------------------------------- |
| `tickets:open`       | Panel                   | Same as `/tiket buka` without reason   |
| `tickets:close:<id>` | First message of ticket | Same as `/tiket tutup` (opener, staff) |

## How a ticket is opened (`threads.ts`)

1. The ticket channel must be set and the bot must have its permissions there.
2. `TicketsService.reserve` inserts an open row without a thread inside one
   transaction. The partial unique index `(guild_id, opener_id) WHERE status = 'open'`
   makes a second click lose. That click gets "being made", or a link if the thread exists.
   A row left without a thread for 60 s (the bot stopped mid-way) is dropped.
3. An existing open ticket is checked on Discord: if the thread is gone, or was
   locked and archived by hand, that ticket is marked closed and a new one is
   made. If it is only auto-archived (a quiet week), it is unarchived and the
   member is sent back to it.
4. A private thread `🎫 0001 · Name` (not invitable, archives after a week) is
   made in the ticket channel. The opener is added, and the first message pings
   only the opener and the staff role (designed ping). If any step fails, the
   thread is deleted and the reservation removed.

Closing marks the row closed first, so two closes at once give one notice.
Then the bot posts the notice and locks and archives the thread. Staff can
still read it, and can reopen it by hand in Discord.

## Events

| Event           | What happens                                   |
| --------------- | ---------------------------------------------- |
| `threadDelete`  | A deleted ticket thread closes its ticket      |
| `channelDelete` | A deleted ticket channel turns the feature off |

## Settings

`channelId` (null = off), `panelMessageId`, `staffRoleId` (null = mod role).

## Table

`tickets` (`id`, `guild_id`, `number`, `thread_id` (null while being made),
`opener_id`, `status`, `created_at`, `closed_at`, `closed_by`). SPEC §9 `tickets`
without `category` (one kind of ticket), with a per-guild `number`. Rows are kept.

## Permissions

Create Private Threads, Send Messages in Threads, Manage Threads (lock,
archive, delete a failed thread). `/tiket channel` also checks View Channel,
Send Messages and Embed Links in the channel, and warns when `@everyone`
lacks Send Messages in Threads there (members could not write in their ticket).

## Notes

- Members who can see the ticket channel still cannot see others' tickets.
  Members with **Manage Threads** see every private thread in it.
- Pinging the staff role in the first message should add that role's members
  to the thread. Check this in the test server (QA): Discord decides it, and
  this repository cannot test it.
