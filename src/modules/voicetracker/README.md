# voicetracker (🎙️ Waktu Voice)

Records how long members spend in voice channels and shows it with
`/voicetime`. Phase E5. No leaderboard (SPEC D10 defers it to v2).

## Commands

| Command                                             | Access   | Description                                |
| --------------------------------------------------- | -------- | ------------------------------------------ |
| `/voicetime [member]` (`!voicetime`, `!waktuvoice`) | everyone | Voice time of the caller or another member |

Anyone may look at anyone (owner's choice, SPEC rev 5.18). The answer shows:
today (from midnight in the guild's time zone), 7 days, 30 days, 180 days,
sessions in 30 days, the most used channel in 30 days, the current channel if
in voice, and the last 5 sessions. A session that crosses a boundary counts
only its part inside the period. Bots are refused.

## What counts

- Joining, moving and leaving a voice or stage channel. Mute, deafen and
  streaming changes are ignored.
- Not counted: bots and the server's AFK channel (moving into it ends the
  session).
- While the module is off for a guild, nothing is recorded and open sessions
  are ended within a minute.

## Events and jobs

| Name                         | What happens                                                                                                                     |
| ---------------------------- | -------------------------------------------------------------------------------------------------------------------------------- |
| `clientReady`                | Startup sync (see below)                                                                                                         |
| `voiceStateUpdate`           | Opens, switches or closes the member's session                                                                                   |
| `voicetracker-sync` (1 min)  | Heartbeat, then the same sync with "now": repairs missed events, ends sessions where the module is off or the bot left the guild |
| `voicetracker-cleanup` (day) | Deletes sessions that ended more than 180 days ago                                                                               |

Across a restart: a member still in the same channel keeps one session (the
downtime counts, since they most likely stayed); every other open session ends
at the last heartbeat, at most a minute before the bot went down.

## Tables

- `voicetracker_sessions` (`guild_id`, `user_id`, `channel_id`, `joined_at`,
  `left_at`; NULL = still in voice). SPEC §9 `voice_sessions`, prefixed.
- `voicetracker_heartbeat`: one row, the last minute this process was alive.

## Intents and permissions

Guild Voice States (already requested by music and core). No extra
permissions.
