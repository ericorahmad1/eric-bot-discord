# codehelper (💻 Saran Thread Kode)

For IT servers: when a message holds a long fenced code block, the bot replies
with an offer to discuss it in a thread, so the channel stays readable.
**Off by default** (`defaultEnabled: false`); an admin turns it on with
`/setup modul`. Phase E5, SPEC rev 5.18.

## Commands

| Command                             | Access | Description                                             |
| ----------------------------------- | ------ | ------------------------------------------------------- |
| `/codehelper lihat`                 | admin  | Line threshold and watched channels                     |
| `/codehelper baris jumlah`          | admin  | Lines that trigger the offer (5–500, default 25)        |
| `/codehelper channel channel aktif` | admin  | Watch or stop watching a text channel; empty list = all |

## How it works (`suggest.ts`)

On `messageCreate` in a text channel (not threads, forums or announcements),
from a member (not a bot or webhook):

1. Skipped when the channel is not watched, the longest code block
   (` ``` ` fenced, closed) is shorter than `minLines`, or the message is for
   the bot (starts with the prefix or a bot mention: `!ask` with code, say).
2. Skipped when the bot lacks View Channel, Send Messages, Embed Links, Create
   Public Threads or Send Messages in Threads there.
3. At most one offer per member per channel per 5 minutes (in memory).
4. The bot replies (no pings) with **🧵 Buat thread** and **Abaikan**. An offer
   nobody answers is deleted after 10 minutes. The timer is lost on restart,
   so after a restart the offer stays.

## Buttons

| Custom id                          | Who          | What it does                                                                                                 |
| ---------------------------------- | ------------ | ------------------------------------------------------------------------------------------------------------ |
| `codehelper:thread:<msg>:<author>` | author, mod+ | Starts a public thread on the code message (archives after a day), pings the author in it, removes the offer |
| `codehelper:dismiss:<author>`      | author, mod+ | Removes the offer                                                                                            |

The thread name is the first line of text before the code, or
`Kode <language> dari <name>`. If the message was deleted, or already has a
thread, the clicker is told and the offer is removed.

## Settings

`minLines` (5–500, default 25), `channelIds` (≤ 25; empty = every text
channel). A deleted channel stays in the list on purpose. Removing it would
leave the list empty, which means every channel.

## Tables, environment

None.

## Permissions

Create Public Threads, Send Messages in Threads. The module also lists the
GuildMessages and Message Content intents. The framework already requests
them for prefix commands.
