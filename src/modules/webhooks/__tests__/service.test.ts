import { createHmac } from 'node:crypto';
import { describe, expect, it, vi } from 'vitest';
import {
  checkUrl,
  maskUrl,
  send,
  sign,
  SIGNATURE_HEADER,
  TIMESTAMP_HEADER,
  type TriggerPayload,
} from '../service.js';

const SECRET = 's'.repeat(32);
const payload: TriggerPayload = {
  event: 'trigger',
  trigger: 'backup',
  message: null,
  guild: { id: 'g', name: 'Guild' },
  channel: null,
  user: { id: 'u', username: 'rin', displayName: 'Rin' },
  bot: 'test-bot',
  sentAt: '2026-01-01T00:00:00.000Z',
};

const respond = (status: number, body?: string, type?: string) =>
  new Response(body ?? null, { status, headers: type ? { 'content-type': type } : {} });

describe('checkUrl', () => {
  it('accepts https and normalises', () => {
    expect(checkUrl(' https://n8n.example.com/webhook/abc ', false)).toEqual({
      ok: true,
      url: 'https://n8n.example.com/webhook/abc',
    });
  });

  it('accepts http only when allowed', () => {
    expect(checkUrl('http://n8n:5678/webhook/abc', false).ok).toBe(false);
    expect(checkUrl('http://n8n:5678/webhook/abc', true).ok).toBe(true);
  });

  it('rejects other schemes, credentials, junk and very long URLs', () => {
    expect(checkUrl('ftp://x.com/a', true).ok).toBe(false);
    expect(checkUrl('https://user:pass@x.com/a', false).ok).toBe(false);
    expect(checkUrl('bukan url', false).ok).toBe(false);
    expect(checkUrl(`https://x.com/${'a'.repeat(500)}`, false).ok).toBe(false);
  });
});

describe('maskUrl', () => {
  it('keeps the host and first segment, hides the secret path', () => {
    expect(maskUrl('https://n8n.example.com/webhook/0f9a-secret')).toBe(
      'https://n8n.example.com/webhook/••••',
    );
    expect(maskUrl('https://hooks.example.com/abc?token=x')).toBe(
      'https://hooks.example.com/abc/••••',
    );
    expect(maskUrl('https://hooks.example.com/')).toBe('https://hooks.example.com');
    expect(maskUrl('nope')).toBe('••••');
  });
});

describe('sign', () => {
  it('is HMAC-SHA256 of "<timestamp>.<body>"', () => {
    const expected = createHmac('sha256', SECRET).update('1700000000.{"a":1}').digest('hex');
    expect(sign(SECRET, 1_700_000_000, '{"a":1}')).toBe(expected);
  });
});

describe('send', () => {
  it('POSTs signed JSON without following redirects', async () => {
    const fetch = vi.fn<typeof globalThis.fetch>(() => Promise.resolve(respond(200)));
    const result = await send('https://x.com/hook', payload, {
      secret: SECRET,
      userAgent: 'test-bot-webhooks',
      now: () => 1_700_000_000_500,
      fetch,
    });
    expect(result).toEqual({ ok: true, status: 200, reply: null });
    const [url, init] = fetch.mock.calls[0]!;
    expect(url).toBe('https://x.com/hook');
    expect(init).toMatchObject({
      method: 'POST',
      redirect: 'error',
      body: JSON.stringify(payload),
    });
    const headers = init!.headers as Record<string, string>;
    expect(headers[TIMESTAMP_HEADER]).toBe('1700000000');
    expect(headers[SIGNATURE_HEADER]).toBe(
      `sha256=${sign(SECRET, 1_700_000_000, JSON.stringify(payload))}`,
    );
    expect(headers['user-agent']).toBe('test-bot-webhooks');
  });

  it('reads a short answer from text or a JSON message field', async () => {
    const run = (response: Response) =>
      send('https://x.com/hook', payload, {
        secret: SECRET,
        userAgent: 'ua',
        fetch: () => Promise.resolve(response),
      });
    expect(await run(respond(200, ' Backup dimulai ', 'text/plain; charset=utf-8'))).toMatchObject({
      reply: 'Backup dimulai',
    });
    expect(
      await run(respond(200, JSON.stringify({ message: 'OK, jalan' }), 'application/json')),
    ).toMatchObject({ reply: 'OK, jalan' });
    expect(await run(respond(200, '{"other":1}', 'application/json'))).toMatchObject({
      reply: null,
    });
    expect(await run(respond(200, '{broken', 'application/json'))).toMatchObject({
      ok: true,
      reply: null,
    });
    expect(await run(respond(200, 'x'.repeat(900), 'text/plain'))).toMatchObject({
      reply: 'x'.repeat(500),
    });
  });

  it('reports HTTP errors, timeouts and network failures', async () => {
    const run = (fetch: typeof globalThis.fetch) =>
      send('https://x.com/hook', payload, { secret: SECRET, userAgent: 'ua', fetch });
    expect(await run(() => Promise.resolve(respond(404)))).toEqual({
      ok: false,
      reason: 'status',
      status: 404,
    });
    const timeout = Object.assign(new Error('timed out'), { name: 'TimeoutError' });
    expect(await run(() => Promise.reject(timeout))).toEqual({ ok: false, reason: 'timeout' });
    expect(await run(() => Promise.reject(new TypeError('fetch failed')))).toEqual({
      ok: false,
      reason: 'network',
    });
  });
});
