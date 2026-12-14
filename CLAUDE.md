# CLAUDE.md

Eric Bot: a Discord bot (discord.js 14, TypeScript strict, Node 24, SQLite via
better-sqlite3). The plan is `docs/SPEC.md` (Indonesian), the single source of
truth for Eric Bot's scope; read the relevant section before writing code.
Phases are in SPEC §15; plan changes are recorded in SPEC §19. Kazawa Bot has
its own SPEC in the kazawa-bot repository: a Kazawa-only decision never goes
here. Shared-code changes are recorded in the SPEC of the bot that asked for
them (SPEC §17.5).

## Commands

- `pnpm dev`: run against the test guild only (`NODE_ENV=development`)
- `pnpm check`: lint + typecheck + tests + shared.lock check. Must pass before any PR.
- `pnpm build`: compile to `dist/`
- `pnpm new:module <name> --description "..."`: scaffold a module from `templates/module`
- `pnpm shared:bump patch|minor`: after changing shared code
- `pnpm sync-shared ../<other-repo> [--dry-run]`: copy the other bot's shared code here (then PR `chore(shared): sync vX.Y.Z from <repo>`)

## Map

- `src/core/`: framework, **shared** with Kazawa Bot, contains no features. Public API = `src/core/index.ts`, imported as `#core`.
- `src/modules/<name>/`: one feature per folder (index, README, commands/, events/, jobs/, service, repository, settings, views, migrations/, __tests__/). All are shared unless listed in `shared.lock` → `botOnlyModules`.
- `src/index.ts`: assembles modules (bot-specific). `src/bot.config.ts`: everything that makes this bot differ (bot-specific).
- `eslint/boundaries.js`: the import-boundary rule. `scripts/`: scaffolding and shared.lock.

## Hard rules

1. A module imports only `#core` and its own files. Never another module (use the event bus, `BusEvents` augmentation), never core internals, never `bot.config.ts` (use `ctx.botConfig`).
2. Shared code never checks which bot it runs in. Differences become `BotConfig` fields with safe defaults.
3. Every command is one `BotCommand` executed through `CommandContext`; no separate `!` and `/` handlers.
4. Only the dispatcher calls `client.on`. Modules declare `events`; jobs check `ctx.handlesGuild(guildId)`.
5. Replies keep `allowedMentions: { parse: [] }` (the default); opt in only for designed pings.
6. Schema changes = a new file in the module's `migrations/` (forward-only). Never edit a merged migration. Tables are prefixed with the module name and reference only framework tables.
7. Config via env validated by zod. Module env goes in `defineModule({ env })`; missing → module off, invalid → startup fails. No secrets or real IDs in code, tests or docs.
8. `ai_mode = 'persistent'` only where `BotConfig` allows it.
9. When the bot speaks in the first person, use `selfRef(ctx.botConfig.persona)` ("Hamba" in Eric Bot, "saya" by default), never a fixed "saya"; address the caller with `ctx.addressAs`. User-facing strings in Indonesian; code, comments, README in English; `docs/USER_GUIDE.md` in Indonesian.
10. Changing `src/core`, shared modules, `templates/`, `eslint/` or the two scripts requires `pnpm shared:bump` and a "Shared" CHANGELOG entry.
11. Git: branch per change, Conventional Commits with the module as scope, one module per PR. Never merge; the owner merges.
12. If a library version or Discord/yt-dlp/Gemini/YouTube/Twitch behaviour differs from SPEC, stop and report. Don't guess.

## Testing

Use `#core/testing`: `createTestDb([module])`, `createTestModuleContext(module)`, `createTestContext({ module, options })`, `opt.*`, `replyText`, `createFakeClock`. Mock external HTTP; never call real APIs in tests.
