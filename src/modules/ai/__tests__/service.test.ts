import { defineBotConfig } from '#core';
import { createFakeClock, createTestModuleContext, TEST_GUILD_ID } from '#core/testing';
import { ApiError } from '@google/genai';
import { describe, expect, it, vi } from 'vitest';
import ai from '../index.js';
import {
  classifyLlmError,
  FallbackProvider,
  LlmError,
  parseModels,
  REST_MS,
  toGeminiContents,
  type LlmRequest,
} from '../provider.js';
import { AiService, cleanAnswer, dayKey, MEMORY } from '../service.js';

const ERIC = defineBotConfig({
  id: 'eric',
  displayName: 'Eric Bot',
  persona: { ownerTitle: 'Tuan', selfReference: 'Hamba', timeZone: 'Asia/Jakarta' },
  ai: {
    allowedModes: ['persistent'],
    defaultMode: 'persistent',
    cooldownMs: { persistent: 5_000 },
    dailyUserLimit: 3,
    dailyGuildLimit: null,
    summaryAccess: 'everyone',
    summaryMaxMessages: 100,
  },
});
const KAZAWA = defineBotConfig({ id: 'kazawa', displayName: 'Kazawa' });

function setup(botConfig = ERIC, reply: (request: LlmRequest) => string | Error = () => 'Jawaban') {
  const ctx = createTestModuleContext(ai, { botConfig });
  const clock = createFakeClock(Date.UTC(2026, 11, 11, 3, 0));
  const requests: LlmRequest[] = [];
  const provider = {
    generate: vi.fn((request: LlmRequest) => {
      requests.push(request);
      const result = reply(request);
      return result instanceof Error
        ? Promise.reject(result)
        : Promise.resolve({ text: result, usage: 42 });
    }),
  };
  const service = new AiService(ctx, { provider, now: clock.now });
  return { ctx, clock, service, provider, requests };
}

const asker = (userId = 'u1', channelId = 'c1') => ({
  guildId: TEST_GUILD_ID,
  channelId,
  userId,
  name: 'Budi',
  guildName: 'Basecamp',
  channelName: 'umum',
});
const guildConfig = (s: ReturnType<typeof setup>) =>
  s.ctx.guilds.ensure(TEST_GUILD_ID, 'Basecamp', { prefix: '!' });
const memoryRows = (s: ReturnType<typeof setup>) =>
  (s.ctx.db.prepare('SELECT COUNT(*) AS n FROM ai_memories').get() as { n: number }).n;

describe('AiService: modes', () => {
  it('gives Eric persistent memory even though the guild row says stateless', () => {
    const s = setup();
    expect(guildConfig(s).aiMode).toBe('stateless');
    expect(s.service.mode(guildConfig(s))).toBe('persistent');
  });

  it('never lets a bot without persistent in allowedModes use it', () => {
    const s = setup(KAZAWA);
    guildConfig(s);
    s.ctx.guilds.update(TEST_GUILD_ID, { aiMode: 'persistent' });
    expect(s.service.mode(guildConfig(s))).toBe('stateless');
    s.ctx.guilds.update(TEST_GUILD_ID, { aiMode: 'short' });
    expect(s.service.mode(guildConfig(s))).toBe('short');
  });

  it('rejects a config whose default mode is not allowed', () => {
    expect(() =>
      defineBotConfig({
        id: 'x',
        displayName: 'X',
        ai: { allowedModes: ['stateless'], defaultMode: 'persistent' },
      }),
    ).toThrow(/defaultMode/);
  });
});

describe('AiService: ask', () => {
  it('sends the persona, remembers the exchange and uses it next time', async () => {
    const s = setup();
    const answer = await s.service.ask({ ...asker(), question: 'siapa kamu?' }, 'persistent');
    expect(answer).toBe('Jawaban');
    const first = s.requests[0]!;
    expect(first.system).toContain('Eric Bot');
    expect(first.system).toContain('"Hamba"');
    expect(first.system).toContain('"Tuan"');
    expect(first.messages).toEqual([{ role: 'user', content: '[Budi] siapa kamu?' }]);
    expect(memoryRows(s)).toBe(2);

    await s.service.ask({ ...asker('u2'), question: 'lanjut' }, 'persistent');
    expect(s.requests[1]!.messages.map((m) => m.role)).toEqual(['user', 'assistant', 'user']);
  });

  it('keeps nothing in stateless mode and per channel otherwise', async () => {
    const s = setup(KAZAWA);
    await s.service.ask({ ...asker(), question: 'halo' }, 'stateless');
    expect(memoryRows(s)).toBe(0);
    await s.service.ask({ ...asker(), question: 'halo' }, 'short');
    await s.service.ask({ ...asker('u1', 'c2'), question: 'halo' }, 'short');
    expect(s.requests[2]!.messages).toHaveLength(1);
  });

  it('short memory keeps 10 turns and forgets after 24 hours', async () => {
    const s = setup(KAZAWA);
    for (let i = 0; i < 7; i++) await s.service.ask({ ...asker(), question: `q${i}` }, 'short');
    expect(s.requests.at(-1)!.messages).toHaveLength(MEMORY.short.turns + 1);
    s.clock.advance(MEMORY.short.ttlMs + 1);
    await s.service.ask({ ...asker(), question: 'lagi' }, 'short');
    expect(s.requests.at(-1)!.messages).toHaveLength(1);
    expect(s.service.cleanup()).toBe(14);
  });

  it('counts usage only after a successful answer', async () => {
    const s = setup(ERIC, () => new LlmError('busy', '429'));
    await expect(s.service.ask({ ...asker(), question: 'x' }, 'persistent')).rejects.toThrow();
    expect(
      s.service.repo.usage(TEST_GUILD_ID, 'u1', dayKey(s.clock.now(), 'Asia/Jakarta')),
    ).toEqual({ user: 0, guild: 0 });
    expect(memoryRows(s)).toBe(0);
  });

  it('adds the replied-to bot message unless it is already remembered', async () => {
    const s = setup(KAZAWA);
    await s.service.ask(
      { ...asker(), question: 'kenapa?', repliedTo: 'Langit biru.' },
      'stateless',
    );
    expect(s.requests[0]!.messages[0]!.content).toContain('Membalas pesan Kazawa: "Langit biru."');
  });
});

describe('AiService: persistent summary', () => {
  it('folds the oldest turns into the summary past 50 turns', async () => {
    let n = 0;
    const s = setup(ERIC, (request) =>
      request.system.includes('merangkum ingatan') ? 'Ringkasan: Budi suka kopi.' : `a${n++}`,
    );
    for (let i = 0; i < 26; i++) {
      s.clock.advance(1_000);
      await s.service.ask({ ...asker(), question: `q${i}` }, 'persistent');
    }
    await vi.waitFor(() => expect(memoryRows(s)).toBe(30));
    expect(s.service.repo.summary(TEST_GUILD_ID, 'c1')).toBe('Ringkasan: Budi suka kopi.');

    await s.service.ask({ ...asker(), question: 'aku suka apa?' }, 'persistent');
    expect(s.requests.at(-1)!.system).toContain('Budi suka kopi');
  });

  it('drops turns past the hard limit when summarising keeps failing', async () => {
    const s = setup(ERIC, (request) =>
      request.system.includes('merangkum ingatan') ? new LlmError('unavailable', 'down') : 'ok',
    );
    for (let i = 0; i < 45; i++)
      await s.service.ask({ ...asker(), question: `q${i}` }, 'persistent');
    await vi.waitFor(() => expect(memoryRows(s)).toBeLessThanOrEqual(80));
  });

  it('/forget clears turns and summary of one channel only', async () => {
    const s = setup();
    await s.service.ask({ ...asker(), question: 'a' }, 'persistent');
    await s.service.ask({ ...asker('u1', 'c2'), question: 'b' }, 'persistent');
    expect(s.service.repo.forget(TEST_GUILD_ID, 'c1')).toBe(2);
    expect(memoryRows(s)).toBe(2);
  });

  it('cleanup removes summaries untouched for 90 days', () => {
    const s = setup();
    s.service.repo.saveSummary(TEST_GUILD_ID, 'c1', 'lama', 0, s.clock.now());
    s.clock.advance(MEMORY.persistent.ttlMs + 1);
    expect(s.service.cleanup()).toBe(1);
    expect(s.service.repo.summary(TEST_GUILD_ID, 'c1')).toBeNull();
  });
});

describe('AiService: admit', () => {
  it('applies the cooldown, and forgive lifts it', () => {
    const s = setup();
    expect(s.service.admit(asker(), 'persistent')).toBeNull();
    expect(s.service.admit(asker(), 'persistent')).toMatch(/Tunggu 5 detik/);
    s.service.forgive(TEST_GUILD_ID, 'u1');
    expect(s.service.admit(asker(), 'persistent')).toBeNull();
  });

  it('stops at the daily user limit and resets at local midnight', async () => {
    const s = setup();
    for (let i = 0; i < 3; i++) await s.service.ask({ ...asker(), question: 'x' }, 'persistent');
    s.clock.advance(10_000);
    expect(s.service.admit(asker(), 'persistent')).toMatch(
      /Jatah tanya AI Budi hari ini sudah habis/,
    );
    s.clock.set(Date.UTC(2026, 11, 11, 17, 0)); // 00:00 WIB on the 12th
    expect(s.service.admit(asker(), 'persistent')).toBeNull();
  });

  it('applies the guild limit where the bot has one', async () => {
    const s = setup(defineBotConfig({ id: 'k', displayName: 'K', ai: { dailyGuildLimit: 2 } }));
    await s.service.ask({ ...asker('u1'), question: 'x' }, 'stateless');
    await s.service.ask({ ...asker('u2'), question: 'x' }, 'stateless');
    expect(s.service.admit(asker('u3'), 'stateless')).toMatch(/Jatah AI server ini/);
  });
});

describe('helpers', () => {
  it('cleanAnswer drops copied speaker prefixes', () => {
    expect(cleanAnswer('[Budi] halo', 'Eric Bot')).toBe('halo');
    expect(cleanAnswer('Eric Bot: halo', 'Eric Bot')).toBe('halo');
    expect(cleanAnswer('[link](x) halo', 'Eric Bot')).toBe('[link](x) halo');
  });

  it('toGeminiContents starts with the user and merges repeated roles', () => {
    expect(
      toGeminiContents([
        { role: 'assistant', content: 'a' },
        { role: 'user', content: 'b' },
        { role: 'user', content: 'c' },
        { role: 'assistant', content: 'd' },
      ]),
    ).toEqual([
      { role: 'user', parts: [{ text: 'b' }, { text: 'c' }] },
      { role: 'model', parts: [{ text: 'd' }] },
    ]);
  });

  it('classifies API errors', () => {
    const api = (status: number) => new ApiError({ message: 'x', status });
    expect(classifyLlmError(api(429)).kind).toBe('busy');
    expect(classifyLlmError(api(403)).kind).toBe('auth');
    expect(classifyLlmError(api(503)).kind).toBe('unavailable');
    expect(classifyLlmError(new Error('fetch failed')).kind).toBe('unavailable');
  });
});

describe('FallbackProvider', () => {
  const request: LlmRequest = {
    system: 's',
    messages: [{ role: 'user', content: 'q' }],
    maxOutputTokens: 10,
  };
  function chain(behaviour: Record<string, () => string | Error>) {
    const clock = createFakeClock();
    const calls: string[] = [];
    const fallbacks: string[] = [];
    const providers = Object.entries(behaviour).map(([name, run]) => ({
      name,
      provider: {
        generate: () => {
          calls.push(name);
          const result = run();
          return result instanceof Error
            ? Promise.reject(result)
            : Promise.resolve({ text: result, usage: 1 });
        },
      },
    }));
    const provider = new FallbackProvider(
      providers,
      (from, error) => fallbacks.push(`${from}:${error.kind}`),
      clock.now,
    );
    return { provider, calls, fallbacks, clock };
  }

  it('moves to the next model when one is busy or down, and rests the failed one', async () => {
    const c = chain({
      a: () => new LlmError('busy', '429'),
      b: () => new LlmError('unavailable', '504'),
      c: () => 'dari c',
    });
    await expect(c.provider.generate(request)).resolves.toMatchObject({
      text: 'dari c',
      model: 'c',
    });
    expect(c.fallbacks).toEqual(['a:busy', 'b:unavailable']);

    await c.provider.generate(request);
    expect(c.calls).toEqual(['a', 'b', 'c', 'c']);

    c.clock.advance(REST_MS.busy + 1);
    await c.provider.generate(request);
    expect(c.calls.slice(4)).toEqual(['a', 'b', 'c']);
  });

  it('does not retry a refusal on another model', async () => {
    const c = chain({ a: () => new LlmError('blocked', 'safety'), b: () => 'ok' });
    await expect(c.provider.generate(request)).rejects.toMatchObject({ kind: 'blocked' });
    expect(c.calls).toEqual(['a']);
  });

  it('throws the last error when every model fails, and tries all again even when resting', async () => {
    const c = chain({
      a: () => new LlmError('busy', '429'),
      b: () => new LlmError('unavailable', 'x'),
    });
    await expect(c.provider.generate(request)).rejects.toMatchObject({ kind: 'unavailable' });
    await expect(c.provider.generate(request)).rejects.toThrow();
    expect(c.calls).toEqual(['a', 'b', 'a', 'b']);
  });

  it('parseModels reads a comma list without blanks or repeats', () => {
    expect(parseModels(' gemini-3.6-flash , gemini-3.5-flash-lite,,gemini-3.6-flash ')).toEqual([
      'gemini-3.6-flash',
      'gemini-3.5-flash-lite',
    ]);
  });

  it('the env accepts one model or a list, and rejects junk', () => {
    const schema = ai.env!;
    const key = 'k'.repeat(30);
    expect(
      schema.safeParse({ GEMINI_API_KEY: key, GEMINI_MODEL: 'gemini-3.6-flash' }).success,
    ).toBe(true);
    expect(
      schema.safeParse({
        GEMINI_API_KEY: key,
        GEMINI_MODEL: 'gemini-3.6-flash, gemini-3.5-flash-lite',
      }).success,
    ).toBe(true);
    expect(schema.safeParse({ GEMINI_API_KEY: key, GEMINI_MODEL: 'gemini 3.6' }).success).toBe(
      false,
    );
  });
});
