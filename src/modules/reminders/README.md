# reminders (⏰ Pengingat)

Personal reminders: a member asks the bot to remind them later, and the bot
pings them in the same channel at that time. Phase E5.

## Commands

All `everyone`. Every answer is ephemeral (prefix answers delete themselves).

| Command                                        | Description                                     |
| ---------------------------------------------- | ----------------------------------------------- |
| `/remind waktu pesan` (`!remind`, `!ingatkan`) | New reminder in this channel                    |
| `/reminders lihat` (`!pengingat lihat`)        | The caller's active reminders in this server    |
| `/reminders hapus nomor` (`!pengingat hapus`)  | Cancel one of the caller's own active reminders |

`nomor` is the reminder id shown by `lihat` and in the confirmation (#12).

### Time formats (`when.ts`)

Times use the guild's `guild_configs.timezone` (default `Asia/Jakarta`).

| Kind     | Examples                                 | Notes                                                |
| -------- | ---------------------------------------- | ---------------------------------------------------- |
| Duration | `10m`, `2j`, `1j30m`, `1j 30m`, `3 hari` | Every number needs a unit; at least 1 minute         |
| Time     | `21:00`, `21.30`, `jam 9`, `pukul 7.30`  | Today, or tomorrow once it has passed                |
| Day word | `besok`, `lusa 08:00`, `hari ini 21:00`  | Without a time: 09:00                                |
| Date     | `25/12`, `25-12 08:00`, `1/1/2027 10:00` | No year: next year once passed; with a year: refused |

At most 1 year ahead. In the prefix form the time may span several words
(`!remind besok 09:00 minum obat`): the longest leading words (up to 4) that
read as a time are the time, the rest is the message. Because every number in
a duration needs a unit, `!remind 10m 2 gelas air` means "10 minutes".

## Limits

25 active reminders per member per server; message up to 1000 characters.

## Job

`reminders-deliver`, every 30 s and at start. For each guild this process
handles and where the module is on, sends up to 20 due reminders per run:

- To the original channel, pinging only the owner
  (`allowedMentions: { users: [owner] }`), the message quoted.
- If the channel is gone or refuses, by DM to the owner instead.
- A reminder is marked delivered before sending, so a crash never pings twice;
  a failed send is logged and not retried.
- More than 2 minutes late (the bot was off): a note says how late.
- While the module is off for a guild, its reminders wait and go out once it
  is switched back on.

The same job deletes delivered reminders after 7 days.

## Table

`reminders` (migration 0001): `id`, `guild_id`, `channel_id`, `user_id`,
`content`, `remind_at`, `delivered_at` (null = active), `created_at`.

## Permissions

Send Messages (already part of core).
