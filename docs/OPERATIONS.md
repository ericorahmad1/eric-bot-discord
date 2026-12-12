# Operations

How to set up, run, back up and move the bot. The bot runs in Docker on the
local Windows PC for now; a VPS comes later with the same files.

## 1. Discord application (one time)

1. <https://discord.com/developers/applications> → your application.
2. **Bot** tab:
   - *Public Bot*: **off** (only you can invite it).
   - *Requires OAuth2 Code Grant*: **off**. If it is on, inviting fails with
     "integration requires code grant".
   - *Privileged Gateway Intents*: turn on **Message Content** and **Server Members**.
   - *Reset Token* → copy it into `.env` as `DISCORD_TOKEN`. Never paste it anywhere else.
3. **General Information**: copy *Application ID* into `DISCORD_CLIENT_ID`.

## 2. IDs

Discord → User Settings → Advanced → **Developer Mode** on. Then right-click
→ *Copy ID*:

| Variable | Value |
|---|---|
| `OWNER_IDS` | Your user ID (comma-separate several) |
| `DEV_GUILD_ID` | The empty test server |
| `ALLOWED_GUILD_IDS` | The real server(s). The test server is always allowed. |

With `ALLOWED_GUILD_IDS` set, the production bot leaves any other server it
is added to.

## 3. Invite the bot

The bot logs its invite URL at startup (`invite URL` line), with exactly the
permissions its enabled modules need. Or build it yourself: replace
`CLIENT_ID` and open the link, once for the test server and once for the real
server:

```
https://discord.com/oauth2/authorize?client_id=CLIENT_ID&scope=bot+applications.commands&permissions=PERMISSIONS
```

`PERMISSIONS` with all E5 modules: `1494971051158` (View Channels,
Send Messages, Embed Links, Attach Files, Read Message History, Use External
Emojis, Moderate Members, Kick Members, Ban Members, Manage Messages, View Audit
Log, Manage Roles, Manage Channels, Manage Threads, Send Messages in Threads,
Create Public Threads, Create Private Threads, Connect, Speak, Use Voice
Activity, Move Members, Mention Everyone). Later
phases need more; `/status` lists missing permissions, and each phase updates
this number. Re-opening the invite link on a server the bot is already in just
updates its permissions.

The bot's role must be **above** the roles of members it moderates and the
roles it hands out (Server Settings → Roles → drag the bot role up).

## 4. Run for development

```bash
pnpm install
cp .env.example .env       # fill it in
pnpm dev
```

`pnpm dev` answers only in `DEV_GUILD_ID` and uses `./data/eric-bot.dev.db`.
It can run at the same time as the Docker bot without answering twice.

Music in `pnpm dev` needs [yt-dlp](https://github.com/yt-dlp/yt-dlp) and
ffmpeg on the PC (on PATH, or `YTDLP_PATH` / `FFMPEG_PATH` in `.env`). Without
them `/play` answers that they are missing; the Docker image already has both.

### Webhooks (n8n)

The `webhooks` module stays off until `WEBHOOK_SIGNING_SECRET` is in `.env`.

1. Make a secret of at least 32 characters, e.g. `openssl rand -hex 32`, and
   put it in `.env` (never in code or chat):

   ```
   WEBHOOK_SIGNING_SECRET=...
   # optional; only when n8n is reached over plain http, e.g. in the same Docker network:
   WEBHOOK_ALLOW_HTTP=true
   ```

2. Give n8n the same secret, so its workflow can check the
   `x-signature-256` header (see `src/modules/webhooks/README.md`).
3. Restart the bot, then in Discord: `/trigger tambah nama url`, and
   `/trigger kirim nama` to test.

### AI (Gemini API key)

The `ai` module stays off until `GEMINI_API_KEY` is in `.env` (`/status`
shows why). To get a key:

1. Open <https://aistudio.google.com> and sign in with a Google account.
2. *Get API key* → *Create API key*, in a new or existing project.
3. Put it in `.env` (never in code or chat):

   ```
   GEMINI_API_KEY=...
   # optional; models tried in order (this is the default):
   GEMINI_MODEL=gemini-3.6-flash,gemini-3.5-flash-lite,gemini-3.1-flash-lite
   ```

   When a model is busy, down or slower than 15 seconds, the bot asks the
   next one and skips the failed one for 2 minutes (log line
   `Gemini model failed, trying the next one`). On the free tier the newest
   model (`gemini-3.8-flash`, 2026-12-11) timed out every time, so it is not
   in the default list.

4. Restart the bot (`pnpm dev`, or `docker compose up -d` for Docker).

Without billing the key is on the **free tier**: Google may use the content to
improve its products, and the rate limits are low. Enabling billing on the
project (Google Cloud Billing) switches it to the paid tier; set a budget alert
there if you do. Both bots can share one key, but they then share its limits.

## 5. Run "production" with Docker

Prerequisites: Docker Desktop (WSL2 backend), with *Settings → General →
Start Docker Desktop when you sign in* enabled.

| Goal | Command |
|---|---|
| Start / update | `docker compose up -d --build` |
| Logs | `docker compose logs -f bot` |
| Stop | `docker compose down` (data stays in the `bot-data` volume) |
| Status | `docker compose ps` |

The container restarts automatically (`restart: unless-stopped`). The PC
must be on and not asleep for the bot to be online.

Optional: limit WSL2 memory in `%UserProfile%\.wslconfig`:

```ini
[wsl2]
memory=4GB
```

## 6. Backups

- Daily backup (7 kept) plus one before every database migration.
- Docker: files appear in `./backups` on the host. Dev: `./data/backups`.
- Restore (Docker):
  ```bash
  docker compose down
  docker run --rm -v eric-bot_bot-data:/data -v "$PWD/backups:/backups" alpine \
    cp /backups/<file>.db /data/eric-bot.db
  docker compose up -d
  ```
  Also delete `/data/eric-bot.db-wal` and `-shm` if they exist before starting.

## 7. Updating

```bash
git checkout main
git pull
docker compose up -d --build
docker compose logs --tail 30 bot
```

Check the logs for `connected to Discord` and one `guild ready` line per
server. If the release changed the invite permissions (CHANGELOG / the
`invite URL` log line), open that URL once per server to update the bot's
permissions, then run `/status` in Discord: no module should show ⚠️.

Music that is playing during an update continues after it, from where it
was (as long as someone is still in the voice channel).

Music: yt-dlp updates itself at start and every 24 hours (`yt-dlp updated`
in the logs). A rebuild also downloads the latest yt-dlp. When YouTube stops
playing, rebuild first: `docker compose build --no-cache bot && docker compose up -d`.

Rollback: `git checkout v0.<n>.0 && docker compose up -d --build`. If the
release you roll back from added a migration, restore the pre-migration
backup too (migrations are forward-only).

## 8. Moving to a VPS (later)

Same `docker-compose.yml`. Copy `.env`, export the `bot-data` volume (or use
the latest file from `./backups`), run `docker compose up -d --build` on the
VPS, then stop the stack on the PC. On Linux, create the backup folder with
the container user's ownership: `mkdir backups && sudo chown 1000:1000 backups`.

## Troubleshooting

| Symptom | Fix |
|---|---|
| `Invalid environment` on start | The listed variables are missing or wrong in `.env` |
| `Discord rejected the intents` | Turn on Message Content + Server Members intents (step 1) |
| `Discord rejected DISCORD_TOKEN` | Reset the token and update `.env` |
| Invite fails: "integration requires code grant" | Bot tab → turn *Requires OAuth2 Code Grant* off, then open the invite link again |
| "The application did not respond" | No bot process is running for that server. Start `pnpm dev` (test server) or `docker compose up -d` (main server). While only one of them runs, the other server gets the maintenance message instead |
| Slash commands missing | They register per server at start; check the bot was invited with `applications.commands` |
| A module shows ⚠️ in `/status` | Its env variables are missing (the reason is shown) |
| Error with a code like `a1b2c3d4` | Search the logs for that code |
| `/play`: "YouTube sedang meminta login" | YouTube blocks the bot's IP for a while. Rebuild for the newest yt-dlp (§7); SoundCloud (`/play sc …`) keeps working. If it lasts, see SPEC §10 (PO token, cookies of a spare Google account) |
| AI: "API key atau model Gemini salah" | `GEMINI_API_KEY` is wrong or revoked, or `GEMINI_MODEL` names a model that no longer exists. Check the log line `AI answer failed`, fix `.env`, restart |
| AI: "kebanyakan pertanyaan (batas Gemini tercapai)" | Every model in `GEMINI_MODEL` hit the key's rate limit or daily quota (free tier). It recovers by itself; members' own quotas are not reduced. Adding another model to the list helps |
| AI: "tidak bisa menghubungi Gemini" | Every model in `GEMINI_MODEL` was down or too slow. Check the `Gemini model failed` log lines; with a single model in `.env`, list several |
| Music: `track failed` / `music process stopped with an error` in the logs | The log line has yt-dlp's or ffmpeg's message. One track failing is normal (deleted/private video); all failing usually means yt-dlp is outdated |
