# music (🎵 Musik)

Phase E3a: the bot stays in a voice channel around the clock. Playback
(yt-dlp + ffmpeg, `/play`, queue) follows in E3b; see SPEC §10.

## Commands

| Command            | Access | Description                                                                 |
| ------------------ | ------ | --------------------------------------------------------------------------- |
| `/join [channel]`  | `mod`  | Join the given voice channel (default: the caller's) and stay there 24/7     |
| `/leave`           | `mod`  | Leave the voice channel and turn 24/7 off                                   |

`/join` refuses stage channels, channels without View Channel + Connect for
the bot, and full channels.

## 24/7 behaviour (`voice.ts`, `events.ts`)

- The home channel is stored in `music_state` (`is_247`, `home_channel_id`).
- On `clientReady` the bot rejoins every home channel of the guilds this
  process serves. A home channel that no longer exists turns 24/7 off.
- When a connection drops, Discord gets 5 s to recover; after that the bot
  rejoins after 10 s, 30 s, 1 min, 2 min, then every 5 min.
- A member moving the bot makes the new channel home. A member disconnecting
  the bot counts as `/leave`. Deleting the home channel turns 24/7 off.
- On shutdown the bot leaves voice but keeps 24/7 on, so it returns after the
  restart.

Connections use `@discordjs/voice`, which brings `@snazzah/davey` for
Discord's voice encryption (DAVE), required since March 2026.

## Events

| Event              | What happens                                       |
| ------------------ | -------------------------------------------------- |
| `clientReady`      | Rejoin 24/7 channels                               |
| `voiceStateUpdate` | Bot moved → new home; bot disconnected → 24/7 off  |
| `channelDelete`    | Home channel deleted → 24/7 off                    |

## Settings / environment

None yet. E3b adds optional `YTDLP_PATH` and `FFMPEG_PATH`.

## Tables

| Table         | Description                                                                 |
| ------------- | --------------------------------------------------------------------------- |
| `music_state` | Per guild: 24/7 flag, home channel, and (from E3b) player state for restore |

## Permissions

Connect, Speak, Use Voice Activity. Intent: Guild Voice States.
