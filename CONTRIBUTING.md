# Contributing

Thanks for helping. This bot is built from self-contained modules, so most
changes touch one folder only.

## Set up

1. Install Node.js 24 and enable pnpm: `corepack enable`.
2. Create your **own** Discord application (Developer Portal → New
   Application → Bot). Turn on *Message Content Intent* and *Server Members
   Intent*.
3. Create an empty Discord server for testing and invite your bot to it.
4. `pnpm install`, `cp .env.example .env`, fill in your token, application ID,
   test server ID (`DEV_GUILD_ID`) and your user ID (`OWNER_IDS`).
5. `pnpm dev`. The bot answers only in your test server.

You don't need API keys for modules you are not working on: a module whose
variables are missing is simply switched off.

## Making a change

1. Open an issue first for anything bigger than a small fix.
2. Branch from `main`: `feat/<module>-<short>`, `fix/<module>-<short>`,
   `docs/<short>`, `chore/<short>`.
3. Follow [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md). New features follow
   [docs/ADDING_A_MODULE.md](docs/ADDING_A_MODULE.md).
4. Run `pnpm check` before pushing; CI runs the same.
5. Commit messages use [Conventional Commits](https://www.conventionalcommits.org/)
   with the module as scope: `feat(music): resume queue after restart`,
   `fix(core): ...`.
6. Open a pull request and fill in the checklist. Keep it to one module or one
   coherent change (ideally under ~400 changed lines excluding tests).

## Rules that CI enforces

- **Module boundaries**: a module imports only from `#core` and its own
  folder; it never imports another module (use the event bus). `src/core`
  never imports modules.
- **Shared code**: `src/core`, shared modules, `templates/` and some scripts
  must stay identical to the sister bot. If you change them, run
  `pnpm shared:bump patch` (fix) or `pnpm shared:bump minor` (feature).
  The maintainer later copies it to the other bot with `pnpm sync-shared`.
- **Migrations are forward-only**: never edit a merged migration; add a new
  file.

## Rules reviewers check

- No secrets, tokens, server IDs or user IDs in code, tests or examples.
- Replies keep mentions off (the default) unless a ping is the point.
- User-facing text is in Indonesian; code, comments and docs are in English
  (except `docs/USER_GUIDE.md` and `docs/SPEC.md`).
- New behaviour has tests; external APIs are mocked.

## Using Claude Code

`CLAUDE.md` gives Claude the same rules. A good prompt template lives in
`docs/MASTER_PROMPT.md`.
