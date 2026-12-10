# moderation (🛡️ Moderasi)

Warnings, timeouts, kicks, bans and bulk message deletion. All commands need
access level `mod` (Eric Bot: owner, admin role or mod role).

## Commands

| Command                            | Bot permission                        | Description                                                                        |
| ---------------------------------- | ------------------------------------- | ---------------------------------------------------------------------------------- |
| `/warn user alasan`                | none                                  | Record a warning, DM the user                                                      |
| `/warnings lihat user`             | none                                  | Active warnings (10 newest)                                                        |
| `/warnings hapus nomor`            | none                                  | Revoke one warning                                                                 |
| `/timeout user durasi [alasan]`    | Moderate Members                      | `10m`, `2j`, `1d`, `1h30m` (max 28 days); `lepas` removes it                       |
| `/kick user [alasan]`              | Kick Members                          | DM first, then kick                                                                |
| `/ban user [hapus_pesan] [alasan]` | Ban Members                           | Works for users who already left; `hapus_pesan` = days of messages to delete (0-7) |
| `/purge jumlah [user]`             | Manage Messages, Read Message History | Up to 100 messages younger than 14 days; never deletes the command message         |

Prefix forms work the same: `!warn @user spam`, `!timeout @user 10m flood`,
`!ban @user 1 raid` or `!ban @user raid`.

## Safety rules (`checks.ts`)

Nobody can act on themselves, the bot, the server owner or a bot owner (bot
owners excepted). The target's highest role must be below the moderator's
(bot owners and the server owner skip this) and, except for warnings, below
the bot's. Discord's own `moderatable` / `kickable` / `bannable` is checked
too. The reason is written to Discord's audit log as `moderator: reason`.

## Events (for the audit module)

| Event                       | When                                |
| --------------------------- | ----------------------------------- |
| `moderation.action`         | warn, timeout, untimeout, kick, ban |
| `moderation.warningRevoked` | `/warnings hapus`                   |
| `moderation.purged`         | `/purge`                            |

## Settings / environment

None.

## Tables

| Table                 | Description                                        |
| --------------------- | -------------------------------------------------- |
| `moderation_warnings` | One row per warning; `revoked_at` set when revoked |
