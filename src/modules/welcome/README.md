# welcome (👋 Welcome)

Welcome and goodbye messages, an optional welcome DM, and one auto-role for
new members.

## Commands

All `admin`.

| Command                          | Description                                                                 |
| -------------------------------- | --------------------------------------------------------------------------- |
| `/welcome lihat`                 | Current settings and the placeholders                                       |
| `/welcome channel [channel]`     | Channel for welcome and goodbye messages; empty = stop posting              |
| `/welcome pesan jenis [teks]`    | Custom text for `sambutan`, `perpisahan` or `dm`; empty `teks` = default    |
| `/welcome perpisahan aktif`      | Goodbye message on/off (default on)                                         |
| `/welcome dm aktif`              | Welcome DM on/off (default off)                                             |
| `/welcome autorole [role]`       | Role given to every new member; empty = off (default off)                   |
| `/welcome tes [jenis]`           | Private preview with the caller as the member                               |

Prefix forms: `!welcome channel #lobby`, `!welcome pesan sambutan Halo {user}!`,
`!welcome autorole @Member`.

## Texts

Placeholders (any case): `{user}` mention, `{nama}` display name, `{server}`
server name, `{jumlah}` member count; a typed `\n` starts a new line. Names are
markdown-escaped. Defaults (`template.ts`):

- welcome: `Selamat datang {user} di **{server}**! Kamu member ke-{jumlah}.`
- goodbye: `**{nama}** telah meninggalkan **{server}**. Sampai jumpa lagi!`
- DM: `Halo {nama}, selamat datang di **{server}**! Jangan lupa baca peraturan server, ya.`

Messages are embeds in the bot's color with the member's avatar (the DM shows
the server name instead). Only the welcome pings, and only the new member.

## Events

| Event               | What happens                                                                         |
| ------------------- | ------------------------------------------------------------------------------------ |
| `guildMemberAdd`    | Auto-role, welcome post and DM, each independent so one failure does not stop the rest |
| `guildMemberRemove`  | Goodbye post after ~3 s, except for banned members (also after a kick)                 |
| `guildBanAdd`        | Remembers the ban for a minute so the goodbye is skipped                               |
| `guildMemberUpdate` | Auto-role once a member passes membership screening                                  |

Bots are ignored: no messages and no auto-role.

Banned members get no goodbye (owner's choice). The ban event and the leave
event can arrive in either order, so the goodbye waits ~3 seconds and then
checks the remembered ban; if none was seen and the bot has Ban Members, it
asks Discord (`guild.bans.fetch`). Without Ban Members and without the event,
the goodbye is sent.

## Auto-role rules (`checks.ts`)

The role may not be `@everyone`, a Discord-managed role, or a role with staff
permissions (Administrator, Manage Server/Roles/Channels/Webhooks/Messages,
Ban, Kick, Moderate Members, Mention Everyone), even for the server owner. It
must be below the bot's highest role and, unless the caller is the server
owner or a bot owner, below the caller's highest role. The rules are checked
again at every join, so a role that was moved up or given staff permissions
later is skipped (logged as a warning). Members who are still `pending`
(membership screening) get the role after they accept the rules.

## Settings (`guild_modules.settings_json`)

| Key              | Default | Description                       |
| ---------------- | ------- | --------------------------------- |
| `welcomeText`    | `null`  | Custom welcome text; null = default |
| `goodbyeEnabled` | `true`  | Post a goodbye message            |
| `goodbyeText`    | `null`  | Custom goodbye text               |
| `dmEnabled`      | `false` | DM new members                    |
| `dmText`         | `null`  | Custom DM text                    |
| `autoRoleId`     | `null`  | Auto-role; null = off             |

The channel is the framework column `guild_configs.welcome_channel_id`.

## Environment

None.

## Tables

None.

## Permissions

Manage Roles (auto-role). Ban Members is used when present (ban check) but not
requested. Intents: Server Members (privileged), Guild Moderation (ban events).
