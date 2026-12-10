# Changelog

Format: [Keep a Changelog](https://keepachangelog.com/). "Shared" lists changes
to code shared with Kazawa Bot (version in `shared.lock`).

## [Unreleased]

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
