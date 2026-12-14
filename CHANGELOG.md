# Changelog

Format: [Keep a Changelog](https://keepachangelog.com/). "Shared" lists changes
to code shared with Kazawa Bot (version in `shared.lock`).

## [Unreleased]

### Shared (v0.19.0) — synced from kazawa-bot
- **music**: DJ role / vote-skip, requested by Kazawa Bot (Kazawa SPEC §10). New `BotConfig.music.skipRule`: `open` (default) or `dj-vote`. With `dj-vote`, `/skip`, `/stop`, ⏭️ and ⏹️ act at once for mods, the DJ role and the track's requester, or when 2 or fewer people listen; anyone else adds a vote that passes when more than half of the human listeners agree. Votes are per track and kept in memory. **Eric Bot keeps `open`** (set explicitly in `bot.config.ts`): no behaviour change.

### Shared (v0.18.0)
- New script **`pnpm sync-shared <path-to-other-repo> [--dry-run]`** (phase K1, SPEC §17.5): copies the other bot repository's shared code here. It adds, replaces and removes shared files, never touches either side's bot-only modules or bot-specific files, and ignores line-ending differences. shared.lock takes the other side's version, hash and shared paths and keeps this repository's `botOnlyModules`; the result is checked by hashing again. Refuses when the other repository has unbumped shared changes, when this one has, when this one is newer, or when both are the same folder. Lists `package.json` dependency versions that differ, since shared code may need them. `scripts/sync-shared.ts` is now a shared path.
- `scripts/shared-lock.ts` exports its helpers (`readLock`, `computeHash`, `sharedFiles`, …) and runs only as a script; behaviour of `shared:check` / `shared:bump` is unchanged.

### Shared (v0.17.1)
- **music**: a voice connection error (e.g. the voice server's DNS lookup failing while the network is down) is logged as `voice connection error` instead of crashing the bot. `@discordjs/voice` emits `error` on the connection, and without a listener Node turns it into an uncaught exception, which shut the bot down (seen in production when the PC lost power). The library reconnects by itself; a connection that stays lost goes back to the 24/7 channel as before.

### Shared (v0.17.0)
- New module **webhooks** (🔗 Webhook), phase E5: named outgoing triggers, admin and slash only. `/trigger tambah nama url [keterangan]` (max 25, https only unless `WEBHOOK_ALLOW_HTTP=true`), `/trigger kirim nama [pesan]` POSTs JSON (trigger, message, guild, channel, user, bot, time) signed with HMAC-SHA256 of `<timestamp>.<body>` (`x-signature-timestamp`, `x-signature-256`), no redirects, 10 s timeout, and shows the HTTP result and a short text answer; `/trigger lihat` (URLs masked), `/trigger hapus`. Needs `WEBHOOK_SIGNING_SECRET` (≥ 32 characters); off without it. Manual triggers only. No table; invite permissions unchanged. SPEC rev 5.22.

### Shared (v0.16.0)
- New module **codehelper** (💻 Saran Thread Kode), phase E5, **off by default**: a message with a fenced code block of at least 25 lines (`/codehelper baris`) in a watched text channel (`/codehelper channel`; none = all) gets a reply with **🧵 Buat thread** (public thread on the message, author pinged there) and **Abaikan**, usable by the author and mods. At most one offer per member per channel per 5 minutes, ignored offers removed after 10 minutes; prefix commands and bot mentions are skipped. No table. Invite permissions unchanged. SPEC rev 5.21.

### Shared (v0.15.0)
- New module **tickets** (🎫 Tiket), phase E5: a panel button (`/tiket channel`) or `/tiket buka [alasan]` opens a private thread in the ticket channel with the opener and a ping to the staff role (`/tiket staff`, default the mod role); one open ticket per member (a member with one gets a link back, an auto-archived one is unarchived). The opener or staff closes it with the button or `/tiket tutup` (locked and archived), and may add members with `/tiket tambah`; `/tiket lihat` (mod) lists open tickets. A deleted thread closes its ticket; a deleted channel turns the feature off. Table `tickets` (SPEC §9 without `category`, plus `number`, `closed_by`). Invite permissions unchanged (thread permissions were already requested). SPEC rev 5.20.
- Core: `ComponentContext.canUse(level)`, so a button can check the clicker's access level like `CommandContext.canUse`.

### Shared (v0.14.0)
- New module **tempvoice** (🔊 Voice Sementara), phase E5: joining the hub voice channel makes a channel for the member in the hub's category (category permissions, owner may always connect) and moves them in; one channel per member, deleted when only bots or nobody is left. Admin: `/tempvoice lihat/hub/nama/limit`. Owner (or mod+): `/vc nama/limit/kunci/buka`; anyone inside: `/vc ambil` once the owner left. Sweep at start and every 5 minutes; a deleted hub turns the feature off. Table `tempvoice_channels`. Permissions Manage Channels, Move Members, Manage Roles: Eric's invite becomes `1494971051158` (adds Move Members). SPEC rev 5.19.

### Shared (v0.13.0)
- New module **voicetracker** (🎙️ Waktu Voice), phase E5: `/voicetime [member]` (`!voicetime`, `!waktuvoice`), open to everyone: today (guild time zone), 7/30/180 days, sessions, most used channel, current channel, last 5 sessions. Joins, moves and leaves are recorded from `voiceStateUpdate`; bots and the AFK channel are not counted. A startup sync ends sessions left open by a restart at the last heartbeat; `voicetracker-sync` (every minute) repairs missed events and ends sessions where the module is off; `voicetracker-cleanup` deletes sessions older than 180 days. Tables `voicetracker_sessions`, `voicetracker_heartbeat`. Invite permissions unchanged.

### Shared (v0.12.0)
- New module **reminders** (⏰ Pengingat), phase E5: `/remind waktu pesan` (`!remind`, `!ingatkan`), `/reminders lihat` and `/reminders hapus nomor` (`!pengingat`). Times: durations (`10m`, `2j`, `1j30m`, `3 hari`), times (`21:00`, `jam 9`), `besok`/`lusa`/`hari ini`, dates (`25/12 08:00`), in the guild's time zone, 1 minute to 1 year ahead; in the prefix form the time may span several words. Up to 25 active reminders per member per server. Job `reminders-deliver` (every 30 s) pings only the owner in the original channel, falls back to a DM, notes late deliveries, and deletes delivered reminders after 7 days. Table `reminders`. Invite permissions unchanged. SPEC rev 5.18 (E5 plan).

### Shared (v0.11.0)
- **ai**: model fallback. `GEMINI_MODEL` takes a comma-separated list tried in order (default `gemini-3.6-flash,gemini-3.5-flash-lite,gemini-3.1-flash-lite`, was `gemini-3.8-flash`, which timed out on the free tier). A busy, failing or slow model (over 15 s; the last one 60 s) is skipped for 2 minutes, a wrong model name for 30 minutes; refusals are not retried. SPEC rev 5.17.

### Shared (v0.10.0)
- New module **ai** (🤖 AI), phase E4: `/ask` (`!tanya`), `/summary` (`!ringkas`), `/forget` (mod, `!lupakan`) with Google Gemini (`@google/genai` 3.9, default model `gemini-3.8-flash`). Memory modes `off`/`stateless`/`short`/`persistent` (50 turns + rolling summary, 90 days); daily quotas per member and guild; cooldown per mode; answers split into at most 4 messages, never pinging; `/summary` sends the channel as delimited data. Hourly `ai-cleanup` job. Tables `ai_memories`, `ai_summaries`, `ai_usage`. Env `GEMINI_API_KEY` (module off without it), optional `GEMINI_MODEL`. Invite permissions unchanged.
- Core: `BotConfig.ai` (`allowedModes`, `defaultMode`, `cooldownMs`, `dailyUserLimit`, `dailyGuildLimit`, `summaryAccess`, `summaryMaxMessages`, `personality`); defaults follow Kazawa's rules in SPEC §4 and never allow `persistent`.
- Core: module hook `conversation(ctx, input)`: `@Bot <text>` that is not a command, and replies to the bot's messages, are offered to modules before the greeting.
- Core: `CommandContext.canUse(level)` for access rules that depend on `BotConfig`; `createTestContext({ access })`.

### Eric Bot
- AI in `bot.config.ts`: persistent memory only, 5 s cooldown, 100 questions per member per day, no guild limit, `/summary` for everyone up to 100 messages (SPEC §4). Gemini free tier (owner, 2026-12-11).

### Shared (v0.9.0)
- **music** phase E3c: the music continues after a restart. The playing track, queue, loop mode and channels are saved on every change, the position every 15 s and on shutdown; on start the bot rejoins the music channel and continues from the saved position, unless the channel is gone or empty. New table `music_queue` (migration 0002). DJ role / vote-skip moves to Kazawa's K1 (SPEC rev 5.15).

### Shared (v0.8.0)
- **music** phase E3b, the player: `/play` (YouTube → SoundCloud, prefixes `yt`/`sc`/`ytm`, slash option `sumber`, YouTube/YouTube Music/SoundCloud links and playlists), `/skip`, `/stop`, `/pause`, `/resume`, `/queue`, `/nowplaying`, `/volume`, `/loop`, `/shuffle`, `/remove`, player buttons ⏯️⏭️⏹️🔁. yt-dlp finds the audio (YouTube is downloaded by yt-dlp and piped into ffmpeg; SoundCloud HLS is read by ffmpeg), ffmpeg encodes Ogg/Opus. The next track is prepared while one plays; a cut-off track resumes once. The bot plays in the caller's channel and returns to its 24/7 channel (or leaves) 2 minutes after the queue ends; stops after 2 minutes with nobody listening. Daily `yt-dlp -U` job. Optional env `YTDLP_PATH`, `FFMPEG_PATH`. No new table (volume uses `music_state.volume`); invite permissions unchanged.
- Core: `BotConfig.music` (`maxQueue`, `maxPerUser`, `maxTrackMinutes`, `playlistLimit`; defaults 100/20/180/50).
- Core: `CommandOption.slashOnly`: the prefix form skips the option, so an earlier free-text option takes the rest of the message.

### Eric Bot
- Music limits in `bot.config.ts`: 100 tracks, 20 per member, 3 hours per track, 50 per playlist (owner, 2026-12-11).
- Docker image: static ffmpeg 8.0 and standalone yt-dlp (image ~690 MB, was ~420 MB).

### Shared (v0.7.0)
- New module **music** (🎵 Musik), phase E3a: `/join [channel]` keeps the bot in a voice channel 24/7 without music (rejoins after restarts and dropped connections), `/leave`; `@discordjs/voice` 0.19 with DAVE voice encryption; table `music_state`. Invite permissions: `1494954273942` (adds Speak, Use Voice Activity).
- Music plan (SPEC rev 5.13): no Lavalink; yt-dlp + ffmpeg inside the bot from E3b.

### Eric Bot
- Registers the music module.

### Shared (v0.6.0)
- New module **reactionroles** (🏷️ Panel Role): button panels for self-assigned roles; modes `multi` ("bebas") and `single` ("pilih satu"); `/rolepanel buat|tambah|hapus-role|hapus|lihat`; panels are redrawn or reposted on change, cleaned up when a role or channel is deleted; tables `reactionroles_panels`, `reactionroles_buttons`. Invite permissions unchanged.

### Eric Bot
- Registers the reactionroles module.

### Shared (v0.5.0)
- New module **welcome** (👋 Welcome): welcome and goodbye embeds in a chosen channel, optional welcome DM, one auto-role (waits for membership screening, never staff roles or bots); no goodbye for banned members; `/welcome lihat|channel|pesan|perpisahan|dm|autorole|tes`; placeholders `{user}` `{nama}` `{server}` `{jumlah}`. No new table; invite permissions unchanged.

### Eric Bot
- Registers the welcome module.

### Shared (v0.4.1)
- management requests **Mention Everyone**, so `/announce` can ping `@everyone` and non-mentionable roles. Invite permissions: `1494918622358`.

### Shared (v0.4.0)
- New module **management** (🧰 Manajemen Server): `/role add|remove`, `/channel lock|unlock` (restores the exact previous permissions), `/slowmode`, `/announce`; `management.*` bus events; table `management_channel_locks`.
- Audit logs management actions with the moderator, and logs a `/role` change once instead of twice.
- `parseDuration` / `describeDuration` moved from moderation to `#core`; `opt.role()` / `opt.channel()` test helpers.

### Eric Bot
- Registers the management module.


### Shared (v0.3.0)
- New module **audit** (📋 Audit Log): message deletes/edits (with text when allowed), member join/leave, roles, nicknames, voice, roles/channels, bans, moderation actions and refused commands; posted to the audit channel and stored in `audit_logs`; daily retention job; `/audit lihat|channel|isi|cari`.
- `BotConfig.audit` (`retentionDays`, `storeMessageContent`); `AnyEventHandler` exported from `#core`.

### Eric Bot
- Registers the audit module: keeps message text, 180-day retention.


### Shared (v0.2.0)
- New module **moderation** (🛡️ Moderasi): `/warn`, `/warnings lihat|hapus`, `/timeout`, `/kick`, `/ban`, `/purge`, with role-hierarchy checks and `moderation.*` bus events.
- Maintenance fallback: dev and prod answer each other's unanswered slash commands with `persona.maintenanceMessage` instead of "The application did not respond".
- Prefix parser: an optional number/mention that doesn't match is skipped, so `!ban @user spam` works with an optional option before the reason.
- `ctx.message` (the invoking prefix message); `opt.user()` test helper.
- `persona.selfReference` + `selfRef()`: how the bot refers to itself (default "saya").

### Eric Bot
- Registers the moderation module; maintenance message in the bot's voice; the bot calls itself "Hamba".

## [0.1.0] - Phase E1: foundation

### Shared (v0.1.0)
- Module system: `defineModule`, registry, typed event bus, per-module env and migrations.
- Unified commands: one definition for `/` and `!`, subcommands, option parsing, access levels, cooldowns, error boundary.
- Dispatcher with the dev/prod guild split; only it subscribes to Discord events.
- SQLite with WAL, forward-only migrations, daily backups with 7-file rotation, backup before migrations.
- Built-in `core` module: `/ping`, `/help`, `/menu`, `/status`, `/setup`.
- Persona: `BotConfig.persona` (owner title, mention replies, time zone). `@Bot <command>` runs commands; a bare mention gets a time-of-day greeting; `ctx.addressAs` / `ctx.isOwner` for replies.
- Module `label` + `emoji`: users see friendly names ("🧭 Umum") instead of internal ids; `/status` shows configuration details to admins only.
- Test helpers (`#core/testing`), module template and `pnpm new:module`, import-boundary lint rule, `shared.lock`.

### Eric Bot
- `bot.config.ts`: addresses the owner as "Tuan"; owner + admin role access, prefix always on, auto-leave unlisted servers.
- Dockerfile and docker-compose for running on the local machine.
