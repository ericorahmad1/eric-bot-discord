# Changelog

Format: [Keep a Changelog](https://keepachangelog.com/). "Shared" lists changes
to code shared with Kazawa Bot (version in `shared.lock`).

## [Unreleased]

## [0.1.0] - Phase E1: foundation

### Shared (v0.1.0)
- Module system: `defineModule`, registry, typed event bus, per-module env and migrations.
- Unified commands: one definition for `/` and `!`, subcommands, option parsing, access levels, cooldowns, error boundary.
- Dispatcher with the dev/prod guild split; only it subscribes to Discord events.
- SQLite with WAL, forward-only migrations, daily backups with 7-file rotation, backup before migrations.
- Built-in `core` module: `/ping`, `/help`, `/menu`, `/status`, `/setup`.
- Test helpers (`#core/testing`), module template and `pnpm new:module`, import-boundary lint rule, `shared.lock`.

### Eric Bot
- `bot.config.ts`: owner + admin role access, prefix always on, auto-leave unlisted servers.
- Dockerfile and docker-compose for running on the local machine.
