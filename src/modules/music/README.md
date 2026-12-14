# music (🎵 Musik)

Plays music from YouTube, YouTube Music and SoundCloud, keeps the bot in a
voice channel around the clock, and picks the music up again after a restart.
Phases E3a (24/7), E3b (player), E3c (restore) and the DJ role / vote-skip
(K1) are done. See SPEC §10.

## Commands

| Command                 | Access    | Description                                                             |
| ----------------------- | --------- | ----------------------------------------------------------------------- |
| `/play <lagu> [sumber]` | everyone  | Search or link; joins the caller's voice channel. Prefix: `!play`, `!p` |
| `/skip`                 | listeners | Skip the current track (may need a vote, see below)                     |
| `/stop`                 | listeners | Stop and clear the queue; the bot goes home (24/7) or leaves (idem)     |
| `/pause`, `/resume`     | listeners | Pause / continue                                                        |
| `/volume [nilai]`       | listeners | 1–150 %, saved per guild (default 80). Without a value: show it         |
| `/loop <mode>`          | listeners | `mati`, `lagu` (this track), `antrean` (whole queue)                    |
| `/shuffle`              | listeners | Shuffle the waiting tracks                                              |
| `/remove <nomor>`       | listeners | Remove a track by its number in `/queue`                                |
| `/queue [halaman]`      | everyone  | The queue, 10 per page (`!q`)                                           |
| `/nowplaying`           | everyone  | Current track with progress (`!np`)                                     |
| `/join [channel]`       | `mod`     | Stay in a voice channel 24/7 (default: the caller's)                    |
| `/leave`                | `mod`     | Leave voice and turn 24/7 off                                           |

"Listeners" = anyone in the bot's voice channel. The "now playing" message
has buttons ⏯️ ⏭️ ⏹️ 🔁 with the same rule.

### Skip and stop: `BotConfig.music.skipRule` (`control.ts`, `vote.ts`)

- `open` (default, Eric Bot): every listener skips and stops at once.
- `dj-vote` (Kazawa Bot): mods and higher, members with the DJ role
  (`/setup role dj`) and whoever asked for the playing track act at once.
  With 2 human listeners or fewer anyone acts at once. Otherwise `/skip`,
  `/stop`, ⏭️ and ⏹️ add a vote, and the action happens when more than half
  of the human listeners voted (3 listeners → 2, 4 → 3, 5 → 3). Skip and stop
  votes are counted apart. Votes belong to the playing track: they are dropped
  when the track changes, and a voter who left the channel no longer counts.
  Votes live in memory only.

### What `/play` accepts (`sources.ts`)

- Text: YouTube first, SoundCloud when YouTube finds nothing or fails.
- A first word `yt`, `sc` or `ytm` picks one source (`/play sc lofi`). The slash
  option `sumber` does the same and wins over a prefix (`slashOnly`, so
  `!play sc lofi` keeps the whole text).
- Links: only `youtube.com`, `youtu.be`, `music.youtube.com`, `soundcloud.com`,
  `on.soundcloud.com` (http/https, no port or credentials). Anything else is
  refused, so yt-dlp is never pointed at another site or a local file.
- Playlist links (`/playlist?list=`, SoundCloud `/sets/`) add the first
  `playlistLimit` tracks. A `watch?v=…&list=…` link plays only the video.

### Limits (`BotConfig.music`, SPEC §4)

Eric Bot: queue ≤ 100 tracks, ≤ 20 per member, tracks ≤ 180 minutes, playlist
links ≤ 50 tracks. Live streams are refused.

## How playback works

1. `ytdlp.ts` runs yt-dlp (`--js-runtimes node`, `-f bestaudio/best`,
   `-O "%()j"`, target always after `--`). Searches return the stream at once;
   playlist entries are read flat and resolved when their turn is near.
2. `ffmpeg.ts` turns the audio into Ogg/Opus, which `@discordjs/voice` sends
   without an Opus library. YouTube links only work when yt-dlp itself
   downloads them, so for YouTube yt-dlp gets its info JSON back on stdin
   (`--load-info-json - -o -`) and pipes into ffmpeg; SoundCloud HLS is read by
   ffmpeg directly. Volume = ffmpeg `volume` filter; a new volume restarts
   ffmpeg at the same position.
3. `player.ts` (one `GuildPlayer` per guild) plays the queue, prepares the next
   track while the current one plays, resumes a cut-off track once from where
   it stopped, and skips tracks that fail (with a message).
4. After the queue ends the bot waits 2 minutes, then goes back to its 24/7
   home channel or leaves. With nobody left in the channel, music stops after
   2 minutes. A pause longer than 1 minute restarts the stream on resume.

Measured in Docker (2026-12-11): first track ≈ 8 s lookup + ≈ 3 s to sound
(SoundCloud ≈ 6 s + 1 s); later tracks start in ≈ 3 s thanks to prefetching.

## After a restart (`repository.ts`, `service.ts`)

- The playing track, the queue, the loop mode and the channels are saved on
  every change; the position every 15 s (`music-save-position` job) and on
  shutdown. A crash loses at most 15 s.
- On `clientReady` each guild that was playing (and that this process serves)
  is resumed: the bot rejoins the music channel, fetches a fresh audio link
  and continues from the saved position, then the queue. Those guilds skip the
  24/7 return; the bot goes home after the music as usual.
- Not resumed (and forgotten) when the channel is gone or nobody is in it;
  the bot then goes to its 24/7 channel. The saved music is also forgotten
  when the queue ends, on `/stop`, `/leave`, or when a member disconnects the
  bot.

## 24/7 behaviour (`voice.ts`, `events.ts`)

- The home channel is stored in `music_state` (`is_247`, `home_channel_id`).
- On `clientReady` the bot rejoins every home channel of the guilds this
  process serves. A home channel that no longer exists turns 24/7 off.
- When a connection drops, Discord gets 5 s to recover; after that the bot
  rejoins after 10 s, 30 s, 1 min, 2 min, then every 5 min.
- `/play` from another channel moves the bot there (unless music is already
  playing elsewhere); these moves of its own do not change home. After the
  music it returns home. `/join` during music elsewhere only sets the new home.
- A member moving the bot makes the new channel home (when it was at home). A
  member disconnecting the bot counts as `/leave` and stops the music.
  Deleting the home channel turns 24/7 off.
- On shutdown the bot stops music and leaves voice but keeps 24/7 on, so it
  returns after the restart.

Connections use `@discordjs/voice`, which brings `@snazzah/davey` for
Discord's voice encryption (DAVE), required since March 2026.

## Events and jobs

| Event / job           | What happens                                                      |
| --------------------- | ----------------------------------------------------------------- |
| `clientReady`         | Resume saved music, then rejoin the other 24/7 channels           |
| `voiceStateUpdate`    | Bot moved/disconnected by a member; nobody left listening → timer |
| `channelDelete`       | Home channel deleted → 24/7 off                                   |
| `ytdlp-update`        | `yt-dlp -U` at start and every 24 h (logs the new version)        |
| `music-save-position` | Every 15 s: save the position of each playing track               |

## Environment

Optional `YTDLP_PATH`, `FFMPEG_PATH` (default `yt-dlp`, `ffmpeg` on PATH). The
Docker image has both: a static ffmpeg 8.0 (`mwader/static-ffmpeg`) and the
standalone `yt-dlp_linux` in `/opt/yt-dlp` (owned by the bot user, so the
update job can replace it). For `pnpm dev` on Windows, install both and put
them on PATH, or music answers that yt-dlp/ffmpeg is missing.

If YouTube asks to sign in ("confirm you're not a bot"), the log says so; see
SPEC §10 for the steps (update, PO token, spare-account cookies).

## Tables

| Table         | Description                                                                                                         |
| ------------- | ------------------------------------------------------------------------------------------------------------------- |
| `music_state` | Per guild: 24/7 flag, home channel, volume; music channel, loop mode, playing track (JSON) and position for restore |
| `music_queue` | The waiting tracks in order (track JSON, requester)                                                                 |

## Permissions

Connect, Speak, Use Voice Activity. Intent: Guild Voice States.
