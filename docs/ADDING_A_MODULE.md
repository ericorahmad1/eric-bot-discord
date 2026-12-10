# Adding a module

The same steps work by hand or with Claude Code (prompt template in
`docs/MASTER_PROMPT.md`).

## 1. Scope first

Open an issue: what problem, which commands, who may use them, what is
stored. Decide whether it is **shared** (default) or **bot-only** (only when it
makes no sense in the other bot, like streaming alerts).

## 2. Scaffold

```bash
pnpm new:module reminders --description "Personal reminders"
```

This creates `src/modules/reminders/` with a working example command, service,
repository, settings, migration and tests.

## 3. Build it, inside out

1. **Migration**: replace `migrations/0001_create_entries.ts`. Prefix tables
   with the module name (`reminders_items`). Reference only framework tables.
2. **Repository**: every SQL statement of the module.
3. **Service + tests**: the logic, without discord.js where possible. Use
   `createTestDb([module])` and `createFakeClock()` from `#core/testing`.
4. **Commands**: thin. Declare `options` once; access with `access`; bot
   permissions with `botPermissions`; slow work starts with `ctx.defer()`.
5. **Events / jobs / components** if needed. Jobs check `ctx.handlesGuild()`.
6. **Settings**: zod schema with defaults; read with `ctx.module.settings<T>(guildId)`.
7. **Env** (third-party keys): add `env: z.object({...})` to `defineModule`,
   document it in `.env.example` and SPEC §12.

## 4. Register

```ts
// src/index.ts
import reminders from './modules/reminders/index.js';
// …
modules: [/* … */, reminders],
```

## 5. Check and try

```bash
pnpm check          # lint, types, tests, shared.lock
pnpm dev            # then use the command in your test server
```

## 6. Document and ship

- Fill in the module `README.md` (commands, events, jobs, tables, settings, env, permissions).
- Add user-facing instructions to `docs/USER_GUIDE.md` (Indonesian).
- Shared module: `pnpm shared:bump minor` and a "Shared" entry in `CHANGELOG.md`.
- Open a PR (one module per PR). After merge: `docker compose up -d --build`.
- Shared module: sync it to the other bot repository and register it there if wanted.

## Checklist

- [ ] `label` (friendly Indonesian name) and `emoji` set; users never see the internal name
- [ ] First-person text uses `selfRef(ctx.botConfig.persona)`, never a fixed "saya"
- [ ] Imports only `#core` and own files
- [ ] No check of which bot is running; differences go into `BotConfig`
- [ ] Mentions stay off unless intended
- [ ] New schema = new migration file
- [ ] Tests for service and at least one command; no real API calls
- [ ] README filled in
