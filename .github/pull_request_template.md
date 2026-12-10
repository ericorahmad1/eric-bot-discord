## What and why

<!-- One module or one coherent change. Link the issue: Closes #123 -->

## How it was tested

<!-- Unit tests, plus manual steps in the test server (SPEC §16 where relevant). -->

## Checklist

- [ ] `pnpm check` passes
- [ ] Scope matches the issue / SPEC; nothing extra
- [ ] Schema changes are new migration files (no edits to merged ones)
- [ ] Tests for new behaviour; external APIs mocked
- [ ] Module README and `docs/USER_GUIDE.md` updated if users see a change
- [ ] Mentions stay off unless a ping is intended
- [ ] No secrets, tokens, server IDs or user IDs
- [ ] Shared code changed → `pnpm shared:bump` + "Shared" entry in CHANGELOG.md
