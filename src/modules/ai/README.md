# ai

Questions and answers with an AI model (Google Gemini) and summaries of a
channel's conversation. Phase E4 (SPEC §11).

## Commands

| Command                                      | Access                       | Description                                                                          |
| -------------------------------------------- | ---------------------------- | ------------------------------------------------------------------------------------ |
| `/ask pertanyaan` (`!ask`, `!tanya`)         | everyone                     | Answers with the persona and the channel's memory                                    |
| `/summary [jumlah]` (`!summary`, `!ringkas`) | `BotConfig.ai.summaryAccess` | Summarises the last messages of this channel (5–100, capped by `summaryMaxMessages`) |
| `/forget` (`!forget`, `!lupakan`)            | mod                          | Deletes the AI memory and summary of this channel                                    |
| `/aimode [mode]` (`!aimode`, `!modeai`)      | admin                        | Shows the guild's memory mode, or sets one of `BotConfig.ai.allowedModes`            |

Talking to the bot also works without a command (core `conversation` hook):

- `@Bot <text>` where `<text>` is not a command name.
- A reply to one of the bot's plain-text messages (not embeds or buttons).

When AI is `off` for the guild, a mention falls back to the greeting.

## Memory modes

The guild's `guild_configs.ai_mode` is used only if `BotConfig.ai.allowedModes`
lists it; otherwise `BotConfig.ai.defaultMode`. So `persistent` exists only
where the bot allows it (Eric Bot).

`/aimode` lists the modes this bot allows and refuses the others (e.g.
`persistent` in Kazawa Bot). Changing the mode deletes every stored turn and
summary of the guild, so nothing kept under the old mode outlives the change.

| Mode         | Kept                                                  | Context sent                              |
| ------------ | ----------------------------------------------------- | ----------------------------------------- |
| `off`        | nothing; commands refuse                              | —                                         |
| `stateless`  | nothing                                               | the question (and the replied-to message) |
| `short`      | 10 turns per channel, 24 hours                        | those turns                               |
| `persistent` | 50 turns per channel, 90 days, plus a rolling summary | summary + turns                           |

A turn is one message (question or answer). In `persistent`, past 50 turns the
oldest are folded into `ai_summaries` down to 30 (after the answer is sent).
If summarising fails, turns beyond 80 are dropped without a summary.

## Limits and safety

- Daily quota per member (`dailyUserLimit`) and per guild (`dailyGuildLimit`),
  counted per local day (`persona.timeZone`). Only successful answers count.
- Cooldown per member per mode (`cooldownMs`), shared by `/ask` and mentions;
  lifted again when Gemini fails.
- Answers are split into at most 4 messages of 2000 characters; mentions are
  never parsed (`allowedMentions.parse = []`).
- Raw mentions in questions and history become readable names before they
  reach the model.
- `/summary` sends the messages as data between `<<<OBROLAN` and `OBROLAN>>>`
  (text imitating the delimiters is defused), skips other bots' messages, and
  is never stored.

## Events, jobs, components

| Job          | Interval              | Description                                                              |
| ------------ | --------------------- | ------------------------------------------------------------------------ |
| `ai-cleanup` | 1 hour (and at start) | Expired turns, summaries untouched for 90 days, usage older than 35 days |

## Environment

| Variable         | Required | Description                                                                                                                |
| ---------------- | -------- | -------------------------------------------------------------------------------------------------------------------------- |
| `GEMINI_API_KEY` | yes      | Google AI Studio key. Missing → module off                                                                                 |
| `GEMINI_MODEL`   | no       | One model or a comma-separated list tried in order. Default `gemini-3.6-flash,gemini-3.5-flash-lite,gemini-3.1-flash-lite` |

### Model fallback

`FallbackProvider` asks the models in order. A model that is busy (429), down
or slow (5xx, or over 15 s; the last model gets 60 s) is skipped for 2
minutes, a wrong model name for 30 minutes, so the next questions go straight
to one that works. A refusal (safety) is not retried on another model. When
every model is resting, all are tried again. Each switch is logged as
`Gemini model failed, trying the next one`.

## Tables

| Table          | Description                                         |
| -------------- | --------------------------------------------------- |
| `ai_memories`  | Turns per `(guild, channel)` with `expires_at`      |
| `ai_summaries` | Rolling summary per `(guild, channel)` (persistent) |
| `ai_usage`     | Requests and tokens per `(guild, user, day)`        |
