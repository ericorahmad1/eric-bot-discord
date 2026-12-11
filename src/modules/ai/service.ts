import { selfRef, type AiMode, type GuildConfig, type ModuleContext } from '#core';
import { chatSystemPrompt, compactRequest, summaryRequest, type ChannelLine } from './prompt.js';
import {
  geminiChain,
  LlmError,
  parseModels,
  type LlmMessage,
  type LlmProvider,
} from './provider.js';

/** Used when `GEMINI_MODEL` is empty: tried in this order (SPEC rev 5.17). */
export const DEFAULT_MODELS = 'gemini-3.6-flash,gemini-3.5-flash-lite,gemini-3.1-flash-lite';
import { AiRepository, type StoredTurn } from './repository.js';

const HOUR = 3_600_000;
const DAY = 24 * HOUR;

/** What each memory mode keeps (SPEC §4). `stateless` and `off` keep nothing. */
export const MEMORY = {
  short: { turns: 10, ttlMs: DAY },
  persistent: { turns: 50, ttlMs: 90 * DAY },
} as const;

/** Persistent: when a channel passes `turns`, the oldest are summarised down to this many. */
const KEEP_AFTER_COMPACT = 30;
/** If summarising keeps failing, turns beyond this are dropped without a summary. */
const HARD_TURN_LIMIT = 80;
/** Stored text per turn; longer questions and answers are cut. */
const MAX_STORED_CHARS = 4_000;
const ANSWER_TOKENS = 4_096;
const COMPACT_TOKENS = 2_048;
/** Usage rows are kept this long (for /status-style questions later). */
const USAGE_KEEP_DAYS = 35;

export type ChatMode = Exclude<AiMode, 'off'>;

export interface Asker {
  guildId: string;
  channelId: string;
  userId: string;
  /** How the bot addresses this person ("Tuan" for owners). */
  name: string;
  guildName: string;
  channelName: string;
}

export interface AskInput extends Asker {
  question: string;
  /** Text of the bot message being replied to, when the question is a reply. */
  repliedTo?: string | null;
}

/** "YYYY-MM-DD" in the bot's time zone: the quota resets at local midnight. */
export function dayKey(now: number, timeZone: string): string {
  return new Intl.DateTimeFormat('en-CA', {
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    timeZone,
  }).format(now);
}

const clip = (text: string, max = MAX_STORED_CHARS) =>
  text.length > max ? `${text.slice(0, max - 1)}…` : text;

/** Removes a "[Name]" or "BotName:" opening the model sometimes copies from the history. */
export function cleanAnswer(text: string, botName: string): string {
  let result = text.trim().replace(/^\[[^\]\n]{1,64}\](?!\()\s*/, '');
  if (result.toLowerCase().startsWith(`${botName.toLowerCase()}:`)) {
    result = result.slice(botName.length + 1).trimStart();
  }
  return result;
}

interface AiEnv {
  GEMINI_API_KEY?: string;
  GEMINI_MODEL?: string;
}

export interface AiTools {
  provider?: LlmProvider;
  now?: () => number;
}

export class AiService {
  readonly repo: AiRepository;
  private readonly provider: LlmProvider;
  private readonly now: () => number;
  private readonly cooldowns = new Map<string, number>();
  private readonly compacting = new Set<string>();

  constructor(
    private readonly ctx: ModuleContext,
    tools: AiTools = {},
  ) {
    const env = ctx.moduleEnv as AiEnv;
    this.repo = new AiRepository(ctx.db);
    this.now = tools.now ?? Date.now;
    this.provider =
      tools.provider ??
      geminiChain(
        env.GEMINI_API_KEY ?? '',
        parseModels(env.GEMINI_MODEL ?? DEFAULT_MODELS),
        (model, error) =>
          ctx.logger.warn(
            { model, kind: error.kind, err: error.message.slice(0, 300) },
            'Gemini model failed, trying the next one',
          ),
      );
  }

  /** The guild's memory mode; a stored mode the bot does not allow falls back to its default. */
  mode(guildConfig: GuildConfig): AiMode {
    const ai = this.ctx.botConfig.ai;
    return ai.allowedModes.includes(guildConfig.aiMode) ? guildConfig.aiMode : ai.defaultMode;
  }

  /**
   * Checks the daily quota and the cooldown; returns why the person must
   * wait, or null and starts the cooldown. Usage is only counted after a
   * successful answer (SPEC §11).
   */
  admit(asker: Pick<Asker, 'guildId' | 'userId' | 'name'>, mode: ChatMode): string | null {
    const ai = this.ctx.botConfig.ai;
    const self = selfRef(this.ctx.botConfig.persona);
    const now = this.now();
    const usage = this.repo.usage(asker.guildId, asker.userId, dayKey(now, this.timeZone));
    if (usage.user >= ai.dailyUserLimit) {
      return `Jatah tanya AI ${asker.name} hari ini sudah habis (${ai.dailyUserLimit} pertanyaan). Coba lagi besok, ya.`;
    }
    if (ai.dailyGuildLimit !== null && usage.guild >= ai.dailyGuildLimit) {
      return `Jatah AI server ini hari ini sudah habis. ${self} bisa menjawab lagi besok.`;
    }
    const key = `${asker.guildId}:${asker.userId}`;
    const until = this.cooldowns.get(key) ?? 0;
    if (until > now) {
      return `Tunggu ${Math.ceil((until - now) / 1000)} detik lagi sebelum bertanya, ya.`;
    }
    this.cooldowns.set(key, now + ai.cooldownMs[mode]);
    if (this.cooldowns.size > 5_000) {
      for (const [entry, end] of this.cooldowns) if (end <= now) this.cooldowns.delete(entry);
    }
    return null;
  }

  /** After a failed request the person may try again right away. */
  forgive(guildId: string, userId: string): void {
    this.cooldowns.delete(`${guildId}:${userId}`);
  }

  /** Answers a question with the channel's memory; throws `LlmError`. */
  async ask(input: AskInput, mode: ChatMode): Promise<string> {
    const now = this.now();
    const memory = mode === 'stateless' ? null : MEMORY[mode];
    const turns = memory ? this.repo.turns(input.guildId, input.channelId, now, memory.turns) : [];
    const summary =
      mode === 'persistent' ? this.repo.summary(input.guildId, input.channelId) : null;

    const question = clip(`[${input.name}] ${input.question.trim()}`);
    const replied =
      input.repliedTo && !turns.some((turn) => turn.content === input.repliedTo)
        ? `(Membalas pesan ${this.ctx.botConfig.displayName}: "${clip(input.repliedTo, 1_500)}")\n`
        : '';
    let system = chatSystemPrompt(this.ctx.botConfig, {
      guildName: input.guildName,
      channelName: input.channelName,
      askerName: input.name,
      now,
    });
    if (summary) system += `\n\nRingkasan percakapan sebelumnya di channel ini:\n${summary}`;
    const messages: LlmMessage[] = [
      ...turns.map(({ role, content }) => ({ role, content })),
      { role: 'user', content: replied + question },
    ];

    const result = await this.provider.generate({
      system,
      messages,
      maxOutputTokens: ANSWER_TOKENS,
    });
    const answer = cleanAnswer(result.text, this.ctx.botConfig.displayName);
    this.repo.addUsage(input.guildId, input.userId, dayKey(now, this.timeZone), result.usage);
    if (memory) {
      this.repo.addExchange(
        input.guildId,
        input.channelId,
        input.userId,
        { question, answer: clip(answer), tokens: result.usage },
        now,
        now + memory.ttlMs,
      );
      if (mode === 'persistent') void this.compact(input.guildId, input.channelId);
    }
    return answer;
  }

  /** /summary over the given lines; throws `LlmError`. */
  async summarize(asker: Asker, lines: readonly ChannelLine[]): Promise<string> {
    const request = summaryRequest(this.ctx.botConfig, {
      channelName: asker.channelName,
      lines,
    });
    const result = await this.provider.generate({
      system: request.system,
      messages: [{ role: 'user', content: request.content }],
      maxOutputTokens: ANSWER_TOKENS,
    });
    this.repo.addUsage(
      asker.guildId,
      asker.userId,
      dayKey(this.now(), this.timeZone),
      result.usage,
    );
    return cleanAnswer(result.text, this.ctx.botConfig.displayName);
  }

  /**
   * Persistent mode: past `MEMORY.persistent.turns`, the oldest turns are
   * folded into the channel summary and deleted. Runs after the answer is sent.
   */
  async compact(guildId: string, channelId: string): Promise<void> {
    const key = `${guildId}:${channelId}`;
    if (this.compacting.has(key)) return;
    const now = this.now();
    const total = this.repo.countTurns(guildId, channelId, now);
    if (total <= MEMORY.persistent.turns) return;
    this.compacting.add(key);
    try {
      const turns: StoredTurn[] = this.repo.turns(guildId, channelId, now, total);
      const old = turns.slice(0, total - KEEP_AFTER_COMPACT);
      const last = old.at(-1);
      if (!last) return;
      const request = compactRequest(
        this.ctx.botConfig,
        this.repo.summary(guildId, channelId),
        old,
      );
      try {
        const result = await this.provider.generate({
          system: request.system,
          messages: [{ role: 'user', content: request.content }],
          maxOutputTokens: COMPACT_TOKENS,
        });
        this.repo.saveSummary(guildId, channelId, clip(result.text, 2_000), last.id, this.now());
      } catch (error) {
        this.ctx.logger.warn({ err: error, guildId, channelId }, 'AI memory summary failed');
        if (total > HARD_TURN_LIMIT) {
          const excess = turns[total - HARD_TURN_LIMIT - 1];
          if (excess) this.repo.deleteTurnsThrough(guildId, channelId, excess.id);
        }
      }
    } finally {
      this.compacting.delete(key);
    }
  }

  /** Hourly job: expired turns, summaries untouched for the retention period, old usage. */
  cleanup(): number {
    const now = this.now();
    const usageBefore = dayKey(now - USAGE_KEEP_DAYS * DAY, this.timeZone);
    let removed = 0;
    for (const guildId of this.repo.guildIds()) {
      if (!this.ctx.handlesGuild(guildId)) continue;
      removed += this.repo.cleanup(guildId, now, now - MEMORY.persistent.ttlMs, usageBefore);
    }
    return removed;
  }

  private get timeZone(): string {
    return this.ctx.botConfig.persona.timeZone;
  }
}

/** User-facing text for a failed request. */
export function llmErrorText(
  error: unknown,
  ctx: { botConfig: ModuleContext['botConfig'] },
): string {
  const self = selfRef(ctx.botConfig.persona);
  const kind = error instanceof LlmError ? error.kind : 'unavailable';
  switch (kind) {
    case 'busy':
      return `${self} sedang kebanyakan pertanyaan (batas Gemini tercapai). Coba lagi sebentar lagi, ya. Jatahmu tidak berkurang.`;
    case 'blocked':
      return `${self} tidak bisa menjawab yang itu. Coba tanyakan dengan cara lain, ya.`;
    case 'auth':
      return 'AI belum bisa dipakai: API key atau model Gemini salah. Kabari admin, ya.';
    default:
      return `${self} sedang tidak bisa menghubungi Gemini. Coba lagi sebentar lagi, ya. Jatahmu tidak berkurang.`;
  }
}

const services = new WeakMap<ModuleContext, AiService>();

/** The context's AI service; `create` lets tests supply a fake provider. */
export function aiFor(
  ctx: ModuleContext,
  create: () => AiService = () => new AiService(ctx),
): AiService {
  let service = services.get(ctx);
  if (!service) {
    service = create();
    services.set(ctx, service);
  }
  return service;
}
