# tempvoice (🔊 Voice Sementara)

"Join to Create": a member who joins the hub voice channel gets their own voice
channel, moved in automatically; the channel is deleted once nobody (bots
aside) is left in it. Phase E5.

## Commands

| Command                    | Access        | Description                                                         |
| -------------------------- | ------------- | ------------------------------------------------------------------- |
| `/tempvoice lihat`         | admin         | Hub, name template, default limit, active channels                  |
| `/tempvoice hub [channel]` | admin         | Set the hub voice channel; empty = off                              |
| `/tempvoice nama template` | admin         | Name of new channels; `{nama}` = owner's display name (`🔊 {nama}`) |
| `/tempvoice limit jumlah`  | admin         | Default user limit of new channels (0 = none)                       |
| `/vc nama nama`            | owner, mod+   | Rename (Discord allows 2 renames per 10 minutes)                    |
| `/vc limit jumlah`         | owner, mod+   | User limit 0–99                                                     |
| `/vc kunci`                | owner, mod+   | `@everyone` may not connect; the owner and whoever is inside may    |
| `/vc buka`                 | owner, mod+   | Removes the lock                                                    |
| `/vc ambil`                | anyone inside | Take over the channel when its owner is no longer in it             |

`/vc` acts on the temp channel the caller is in. Answers are ephemeral.

## How a channel is made (`voice.ts`)

1. A member (not a bot) joins the hub.
2. If they already own a temp channel, they are moved back into it.
3. Otherwise (at most once per 10 s per member) the bot creates a voice
   channel in the hub's category with the hub's bitrate, the template name and
   the default limit, syncs its permissions with the category, and gives the
   owner View Channel + Connect.
4. The member is moved in. If that fails (they already left the hub), the
   channel is deleted again.

Missing permissions in the hub (View Channel, Manage Channels, Move Members,
Connect) are checked by `/tempvoice hub` and logged on each join.

## Events and jobs

| Name                      | What happens                                                                     |
| ------------------------- | -------------------------------------------------------------------------------- |
| `voiceStateUpdate`        | Leaving a temp channel deletes it when empty; joining the hub makes one          |
| `channelDelete`           | A temp channel deleted by hand is forgotten; a deleted hub turns the feature off |
| `clientReady`             | Sweep (channels emptied while the bot was away)                                  |
| `tempvoice-sweep` (5 min) | Forgets missing channels, deletes empty ones older than 30 s                     |

## Settings

`hubChannelId` (null = off), `nameTemplate` (default `🔊 {nama}`, ≤ 100),
`defaultLimit` (0–99, default 0).

## Table

`tempvoice_channels` (`channel_id`, `guild_id`, `owner_id`, `created_at`).
SPEC §9 `temp_voice_channels`, prefixed.

## Permissions

Manage Channels, Move Members, and Manage Roles ("Manage Permissions" on the
channels it makes: the owner's access and `/vc kunci`).
