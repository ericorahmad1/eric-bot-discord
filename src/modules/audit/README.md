# audit (📋 Audit Log)

Records server activity in `audit_logs` and posts each entry to the audit
channel, if one is set. Entries older than `botConfig.audit.retentionDays`
(Eric 180, Kazawa 30) are deleted daily.

## Commands

| Command                     | Access | Description                                                                                               |
| --------------------------- | ------ | --------------------------------------------------------------------------------------------------------- |
| `/audit lihat`              | admin  | Channel, content policy, retention                                                                        |
| `/audit channel [channel]`  | admin  | Where entries are posted; empty = stop posting (still stored)                                             |
| `/audit isi aktif`          | admin  | Store message text of deletes/edits (default: `botConfig.audit.storeMessageContent`; Eric on, Kazawa off) |
| `/audit cari user [jumlah]` | mod    | Latest entries where the user acted or was acted on                                                       |

## What is recorded

| Source           | Types                                                                                                                                                                                                                                                          |
| ---------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Gateway          | `message.deleted`, `message.edited`, `message.bulkDeleted`, `member.joined`, `member.left`, `member.rolesChanged`, `member.nicknameChanged`, `voice.joined/left/moved`, `role.created/deleted/updated`, `channel.created/deleted/updated`, `ban.added/removed` |
| Bus (moderation) | `moderation.warn/timeout/untimeout/kick/ban`, `moderation.warningRevoked`, `moderation.purged`                                                                                                                                                                 |
| Bus (management) | `management.roleAdded/roleRemoved`, `management.channelLocked/channelUnlocked`, `management.slowmode`, `management.announced`                                                                                                                                  |
| Bus (core)       | `command.denied` (access refusals only, SPEC QA #5)                                                                                                                                                                                                            |

Notes:

- Messages from bots are ignored, and so are role position/color changes and voice mute/deafen changes.
- The text of a deleted or edited message is only known if the bot saw it since its last start (discord.js keeps the last 200 messages per channel). Older messages show "isi tidak tersedia".
- A ban, kick or purge done through the bot is logged once, as the moderation entry, and so is a single role change done with `/role`. The matching gateway event is skipped (a 3 s settle window, `RecentActions`).
- For bans done in Discord itself, the moderator and reason come from Discord's audit log (needs View Audit Log).

## Intents / partials / permissions

Intents: Guild Members (privileged), Guild Voice States, Guild Moderation.
Partials: Message, Channel, GuildMember. Permission: View Audit Log.

## Settings

| Key                   | Default              | Description         |
| --------------------- | -------------------- | ------------------- |
| `storeMessageContent` | `null` (bot default) | Set by `/audit isi` |

The audit channel is `guild_configs.audit_channel_id` (framework table).

## Tables

| Table        | Description                                                 |
| ------------ | ----------------------------------------------------------- |
| `audit_logs` | One row per entry; `metadata_json` holds type-specific data |
