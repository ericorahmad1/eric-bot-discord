# webhooks (🔗 Webhook)

Named outgoing triggers for n8n (or any automation that accepts a webhook):
an admin registers `backup-harian → https://n8n…/webhook/…`, then runs
`/trigger kirim nama:backup-harian`. Each request is signed with HMAC-SHA256
so the receiver can check it came from the bot. Phase E5, SPEC rev 5.18/5.22.
Manual triggers only; server events are not sent automatically (owner's
choice, may come later).

## Commands

All are **admin** and **slash only**: a URL holds n8n's secret path, and the
prefix form would put it in a visible channel message.

| Command                                 | Description                                             |
| --------------------------------------- | ------------------------------------------------------- |
| `/trigger kirim nama [pesan]`           | Send the trigger (cooldown 5 s); shows the HTTP result  |
| `/trigger tambah nama url [keterangan]` | Add, or replace a trigger with the same name (max 25)   |
| `/trigger hapus nama`                   | Remove a trigger                                        |
| `/trigger lihat`                        | List triggers (URLs masked) and how to check signatures |

Names: lowercase letters, digits and `-`, max 32. URLs: `https://` only,
unless `WEBHOOK_ALLOW_HTTP=true`. No user name or password in the URL, max
500 characters. URLs are shown masked (`https://host/webhook/••••`) and never
logged.

## Request

`POST <url>` with `content-type: application/json` and
`user-agent: <bot id>-webhooks`. Redirects are refused, the timeout is 10 s,
and there are no retries. Body:

```json
{
  "event": "trigger",
  "trigger": "backup-harian",
  "message": "teks dari opsi pesan, atau null",
  "guild": { "id": "…", "name": "…" },
  "channel": { "id": "…", "name": "…" },
  "user": { "id": "…", "username": "…", "displayName": "…" },
  "bot": "eric-bot",
  "sentAt": "2026-12-12T04:00:00.000Z"
}
```

Headers for verification:

- `x-signature-timestamp`: Unix seconds.
- `x-signature-256`: `sha256=` + hex HMAC-SHA256 of `<timestamp>.<raw body>`
  with `WEBHOOK_SIGNING_SECRET`.

The receiver should recompute it from the raw body, compare it in constant
time, and reject timestamps older than a few minutes (replays).

If the answer is `text/plain`, or JSON with a string `message`, up to 500
characters are shown to the admin. So n8n's _Respond to Webhook_ node can
report back.

## Environment

| Variable                 | Required | Description                                                                  |
| ------------------------ | -------- | ---------------------------------------------------------------------------- |
| `WEBHOOK_SIGNING_SECRET` | yes      | ≥ 32 characters (`openssl rand -hex 32`); module off without it              |
| `WEBHOOK_ALLOW_HTTP`     | no       | `true` allows `http://` URLs (n8n beside the bot in Docker); default `false` |

## Settings

`triggers`: up to 25 `{ name, url, description }`.

## Tables, events, permissions

None.

## Notes

The URL is not checked against private addresses: only admins can set it,
and Eric serves the owner's own servers. With `WEBHOOK_ALLOW_HTTP=true`, an
admin can reach services on the bot's network on purpose. Keep it off where
admins are not trusted with that.
