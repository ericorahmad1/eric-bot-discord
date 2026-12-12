# Architecture

The goal: one feature can be read, tested, reviewed and removed without
touching any other feature. To understand a feature you read one folder.

## Layers

| Layer | Where | Contains | Shared with Kazawa Bot |
|---|---|---|---|
| Framework | `src/core` | Client setup, dispatcher, command router, database, scheduler, UI helpers. **No features.** | Yes |
| Modules | `src/modules/<name>` | One feature each | Yes, unless listed in `shared.lock` → `botOnlyModules` |
| Bot | `src/index.ts`, `src/bot.config.ts` | Which modules run, and how this bot differs | No |

```text
src/index.ts ──► createBot({ config, modules })
                    │
                    ├─ ModuleRegistry   validates modules, env, intents, permissions, commands
                    ├─ Database         SQLite (WAL) + migrations per module + backups
                    ├─ Dispatcher       the only client.on(); dev/prod guild filter; error boundary per handler
                    ├─ CommandRouter    slash + prefix → module on? → access → bot perms → cooldown → execute
                    ├─ EventBus         typed events between modules
                    └─ Scheduler        module jobs + daily backup
```

## A module

```text
src/modules/reminders/
├── index.ts            defineModule({...}): the module's only public export
├── README.md           commands, events, jobs, tables, settings, env, permissions
├── commands/remind.ts  thin: read options → call service → reply
├── events/             Discord event handlers (through the dispatcher)
├── jobs/               scheduled work
├── service.ts          business logic, no discord.js where possible
├── repository.ts       every SQL statement of this module
├── settings.ts         zod schema for per-guild settings
├── views.ts            embeds and components
├── migrations/         0001_xxx.ts, 0002_xxx.ts … (forward-only)
└── __tests__/
```

`defineModule` declares everything the framework needs to know:

```ts
export default defineModule({
  name: 'reminders',                 // internal id: folder, database, logs
  label: 'Pengingat',                // what users see in /help, /menu, /status, /setup
  emoji: '⏰',
  description: 'Pengingat pribadi',
  intents: [],                       // gateway intents (the bot requests the union)
  permissions: [PermissionFlagsBits.SendMessages],
  env: z.object({ /* module env: missing → module off, invalid → startup fails */ }),
  settings,                          // zod, per guild, with defaults
  defaultEnabled: true,
  migrations,
  commands: [remind, reminders],
  events: [defineEvent('guildMemberRemove', onLeave)],
  components: [snoozeButton],        // custom id "<module>:<id>[:data]"
  jobs: [deliverDue],
  init(ctx) { /* subscribe to bus events */ },
});
```

From the module list the framework derives gateway intents, slash commands
per guild, `/help`, `/status`, and which migrations to run.

## Commands: one definition, two entry points

A `BotCommand` lists its `options` once. The router builds the slash command
from them and parses `!command args` with the same list (the last string
option takes the rest of the line). Both forms reach `execute(ctx)` with the
same `CommandContext`:

- `ctx.options.getString('name')`, `getUser`, `getRole`, `getChannel`, …
- `ctx.reply(payload, { ephemeral })`: slash ephemeral, or prefix reply that deletes itself
- `ctx.defer()`: slash `deferReply`, or the typing indicator
- `ctx.module`: the module context (db, logger, bus, settings)
- `ctx.botConfig`, `ctx.guildConfig`
- `ctx.addressAs`: how to address the caller ("Tuan" for Eric's owner, else their display name); `ctx.isOwner`

`@Bot <command>` works like the prefix; a bare mention gets a greeting
(`persona.respondToMention`).

Access levels are `everyone < mod < admin < owner` (SPEC §8.2). Subcommands
can override their parent's level.

## Talking between modules

Modules never import each other. They publish typed events instead:

```ts
// moderation/events.ts
declare module '#core' {
  interface BusEvents {
    'moderation.warned': { guildId: string; userId: string; moderatorId: string; reason: string };
  }
}
ctx.module.bus.emit('moderation.warned', { ... });

// audit/index.ts
init(ctx) { ctx.bus.on('moderation.warned', (e) => log(e)); }
```

If audit is switched off, moderation still works.

## Dev and production with one token

`NODE_ENV=development` (`pnpm dev`) answers only in `DEV_GUILD_ID`;
production (Docker) answers everywhere except there. The filter sits in the
dispatcher, so no handler can bypass it.

Each process is also the other's fallback: if a slash command in the other
process's guilds is still unanswered after ~2.3 s (that process is down), it
replies with `persona.maintenanceMessage` instead of Discord's "The
application did not respond". So commands that may take over ~2 s must call
`ctx.defer()` first. Scheduled jobs must check
`ctx.handlesGuild(guildId)` for per-guild work.

## Database

One SQLite file per bot. Framework tables: `schema_migrations`,
`guild_configs`, `guild_modules`. Every other table belongs to one module,
is created by that module's migrations and may reference only framework
tables. A backup is written before new migrations run, and daily (7 kept).

## Differences between bots

Everything in SPEC §4 is a field in `BotConfig` (`src/bot.config.ts`).
Shared code reads `ctx.botConfig` and never checks the bot's name.

## Shared code across two repositories

Eric Bot and Kazawa Bot are separate repositories with identical shared code.
`shared.lock` stores a version and a hash of the shared paths; CI fails if the
code changed without `pnpm shared:bump`. The other repository then copies the
shared paths with `pnpm sync-shared ../<repo> [--dry-run]`, which refuses
unbumped or older code, leaves bot-only modules alone, and re-checks the hash.
The result is opened as a PR `chore(shared): sync vX.Y.Z from <repo>`.

## Enforcement

`eslint/boundaries.js` fails the build on forbidden imports; a lint rule
forbids `client.on` outside the dispatcher; `shared.lock` guards shared code.
