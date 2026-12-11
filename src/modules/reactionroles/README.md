# reactionroles (🏷️ Panel Role)

Panels of buttons that let members take and drop roles themselves.

## Commands

All `admin`.

| Command                                           | Description                                                            |
| ------------------------------------------------- | ---------------------------------------------------------------------- |
| `/rolepanel buat channel judul [keterangan] [mode]` | New panel; posts its message. `mode`: `bebas` (default) or `satu`     |
| `/rolepanel tambah panel role [label] [emoji]`     | Add a role button (label defaults to the role name)                    |
| `/rolepanel hapus-role panel role`                 | Remove a role button; members keep the role                            |
| `/rolepanel hapus panel`                           | Delete the panel and its message; members keep their roles             |
| `/rolepanel lihat`                                 | List panels with their number, link, mode and roles                    |

`panel` is the per-server number shown by `lihat` (#1, #2, …). In
`keterangan`, a typed `\n` starts a new line. `emoji` accepts one unicode emoji
(skin tones, flags, keycaps and ZWJ sequences included) or a server emoji
(`<:name:id>`).

## Buttons (`components.ts`)

Custom id `reactionroles:toggle:<panelId>:<roleId>`, access `everyone`. A click
gives the role, or removes it when the member has it; the answer is ephemeral.
In `single` ("pilih satu") mode, taking a role first removes the member's other
roles from the same panel. Buttons whose role was removed from the panel answer
"no longer valid".

## Safety rules (`checks.ts`)

A panel role may not be `@everyone`, a Discord-managed role, or a role with
staff permissions (Administrator, Manage Server/Roles/Channels/Webhooks/
Messages, Ban, Kick, Moderate Members, Mention Everyone), even for the server
owner. It must be below the bot's highest role and, unless the caller is the
server owner or a bot owner, below the caller's highest role. Clicks check
again, so a role moved up or given staff permissions later is refused (and
logged as a warning).

## Panel message

One embed (title, description, the role list, a footer explaining the mode)
with up to 25 buttons in rows of 5. Every change edits the message; if it was
deleted, the bot posts a new one in the same channel.

## Events

| Event           | What happens                                              |
| --------------- | --------------------------------------------------------- |
| `roleDelete`    | The role is removed from every panel; panels are redrawn  |
| `channelDelete` | Panels in that channel are deleted                        |

## Settings / environment

None.

## Tables

| Table                   | Description                                                 |
| ----------------------- | ----------------------------------------------------------- |
| `reactionroles_panels`  | One row per panel: number per guild, channel, message, mode |
| `reactionroles_buttons` | Buttons of a panel (role, label, emoji, order); cascades    |

## Permissions

Manage Roles.
