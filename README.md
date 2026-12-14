# Eric Bot

A personal Discord bot for a private friends' server, built from small,
self-contained modules. Every command works both as a slash command (`/help`)
and with a text prefix (`!help`), from a single definition.

> Status: **phase E1 (foundation)**. The framework and the built-in commands
> are done; features arrive module by module (see [Roadmap](#roadmap)).

## Features

| Module | What it does | Phase |
|---|---|---|
| `core` | `/help`, `/menu`, `/status`, `/ping`, `/setup`; replies to mentions with a greeting | ✅ E1 |
| `moderation`, `management`, `audit`, `welcome`, `reactionroles` | Server management | ✅ E2 |
| `music` | Music from YouTube, YouTube Music, SoundCloud (`/play`, queue, player buttons) with yt-dlp + ffmpeg, continues after restarts; 24/7 voice presence (`/join`, `/leave`) | ✅ E3 |
| `ai` | `/ask`, `@bot` questions and replies, `/summary`, `/forget`, with per-channel memory (Gemini) | ✅ E4 |
| `reminders` | `/remind`, `/reminders`: personal reminders, delivered in the channel (or by DM) | ✅ E5 |
| `voicetracker` | `/voicetime`: how long members spend in voice (180 days, AFK channel excluded) | ✅ E5 |
| `tempvoice` | Join to Create: a hub voice channel makes a channel per member, deleted when empty (`/vc`, `/tempvoice`) | ✅ E5 |
| `tickets` | Help tickets as private threads with staff, from a panel button or `/tiket buka` | ✅ E5 |
| `codehelper` | For IT servers (off by default): offers a thread for messages with long code blocks | ✅ E5 |
| `webhooks` | `/trigger`: signed outgoing webhooks to n8n or other automation (admin) | ✅ E5 |

A sister bot for a public community, [Kazawa Bot](https://github.com/ericorahmad1/Kazawa-bot-discord),
shares the same framework and modules (see [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md))
and keeps its own plan in that repository.

## Tech stack

Node.js 24 · TypeScript (strict) · discord.js 14 · SQLite (better-sqlite3, WAL)
· zod · pino · Vitest · Docker Compose.

## Quick start

Requirements: Node.js 24, pnpm 10 (`corepack enable`), a Discord application
and an empty test server.

```bash
pnpm install
cp .env.example .env        # fill in token, IDs (see comments in the file)
pnpm dev                    # answers only in DEV_GUILD_ID
```

Run it permanently with Docker:

```bash
docker compose up -d --build
docker compose logs -f bot
```

Details: [docs/OPERATIONS.md](docs/OPERATIONS.md). How to use the bot (in
Indonesian): [docs/USER_GUIDE.md](docs/USER_GUIDE.md).

## Development

| Command | Does |
|---|---|
| `pnpm dev` | Run with hot reload against the test server |
| `pnpm check` | Lint + typecheck + tests + shared-code check (what CI runs) |
| `pnpm build` / `pnpm start` | Compile to `dist/` and run it |
| `pnpm new:module <name>` | Scaffold a new module |

The code is organised as a small framework (`src/core`) plus one folder per
feature (`src/modules/<name>`). Read [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md)
first, then [docs/ADDING_A_MODULE.md](docs/ADDING_A_MODULE.md).

## Roadmap

E1 foundation → E2 moderation & management → E3 music → E4 AI → E5 community &
personal tools → E6 hardening. The full plan, in Indonesian, is in
[docs/SPEC.md](docs/SPEC.md).

## Contributing

Contributions are welcome. See [CONTRIBUTING.md](CONTRIBUTING.md). Security
issues: [SECURITY.md](SECURITY.md).

## License

[MIT](LICENSE)
