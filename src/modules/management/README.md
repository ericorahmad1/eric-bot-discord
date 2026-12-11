# management (🧰 Manajemen Server)

Member roles, channel locks, slowmode and announcements.

## Commands

| Command                                  | Access  | Bot permission                            | Description                                                                                  |
| ---------------------------------------- | ------- | ----------------------------------------- | -------------------------------------------------------------------------------------------- |
| `/role add user role [alasan]`           | `admin` | Manage Roles                              | Give a role                                                                                  |
| `/role remove user role [alasan]`        | `admin` | Manage Roles                              | Take a role away                                                                             |
| `/channel lock [channel] [alasan]`       | `mod`   | Manage Channels, Manage Roles             | Members can no longer write (voice: join); the bot keeps the old permissions to restore them |
| `/channel unlock [channel] [alasan]`     | `mod`   | Manage Channels, Manage Roles             | Restore exactly the permissions from before the lock                                         |
| `/slowmode durasi [channel]`             | `mod`   | Manage Channels (threads: Manage Threads) | `10` (seconds), `30s`, `5m`, `1j`, max 6 hours; `off` turns it off                           |
| `/announce channel pesan [judul] [ping]` | `admin` | Send Messages, Embed Links                | Embed announcement; `\n` = new line; slash only                                              |

Prefix forms: `!role add @user @role`, `!channel lock #channel alasan`,
`!slowmode 10s #channel`.

## Safety rules

- `/role` (`checks.ts`): never `@everyone` or Discord-managed roles (bot,
  booster, integration); the role must be below the bot's highest role. Unless
  the caller is the server owner or a bot owner, the role must also be below
  the caller's highest role, the target's highest role must be below the
  caller's, and **staff roles** (Administrator, Manage Server/Roles/Channels/
  Webhooks/Messages, Ban, Kick, Moderate Members, Mention Everyone) are refused.
- `/channel lock` saves the previous state of every permission it changes
  (`@everyone` and the bot's own overwrite) in `management_channel_locks`.
  Unlock puts those values back, so a channel that was read-only before stays
  read-only. A channel that is already closed to members, or was not locked by
  the bot, is left alone. The bot also gives itself Send Messages there so it
  can still post.
- Discord only lets a bot deny permissions it has itself, so the module asks
  for Send Messages in Threads, Create Public/Private Threads and Connect.
- `/announce` pings only the chosen role. `@everyone` and roles that are not
  mentionable need the bot's **Mention Everyone** permission, which the module
  requests; if a server removes it, the command explains what is missing.

## Events (for the audit module)

| Event                    | When                        |
| ------------------------ | --------------------------- |
| `management.roleChanged` | `/role add`, `/role remove` |
| `management.channelLock` | `/channel lock`, `unlock`   |
| `management.slowmode`    | `/slowmode`                 |
| `management.announced`   | `/announce`                 |

## Settings / environment

None.

## Tables

| Table                      | Description                                           |
| -------------------------- | ----------------------------------------------------- |
| `management_channel_locks` | Locked channels and their permissions before the lock |
