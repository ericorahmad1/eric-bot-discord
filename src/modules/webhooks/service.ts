import { createHmac } from 'node:crypto';

export const NAME = /^[a-z0-9][a-z0-9-]{0,31}$/;
export const URL_MAX = 500;
export const TIMEOUT_MS = 10_000;
/** How much of the endpoint's answer is shown back. */
export const REPLY_MAX = 500;
export const SIGNATURE_HEADER = 'x-signature-256';
export const TIMESTAMP_HEADER = 'x-signature-timestamp';

export interface WebhooksEnv {
  WEBHOOK_SIGNING_SECRET: string;
  WEBHOOK_ALLOW_HTTP: 'true' | 'false';
}

export type UrlCheck = { ok: true; url: string } | { ok: false; reason: string };

/** https only (http when allowed, e.g. n8n next to the bot in Docker); no credentials. */
export function checkUrl(input: string, allowHttp: boolean): UrlCheck {
  const value = input.trim();
  if (value.length > URL_MAX) return { ok: false, reason: `URL maksimal ${URL_MAX} karakter.` };
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    return { ok: false, reason: 'URL tidak valid.' };
  }
  const httpOk = allowHttp && url.protocol === 'http:';
  if (url.protocol !== 'https:' && !httpOk) {
    return {
      ok: false,
      reason: allowHttp
        ? 'URL harus diawali https:// atau http://.'
        : 'URL harus diawali https://.',
    };
  }
  if (url.username || url.password) {
    return { ok: false, reason: 'URL tidak boleh berisi nama pengguna atau kata sandi.' };
  }
  return { ok: true, url: url.toString() };
}

/** `https://n8n.example.com/webhook/••••`: the host and first path segment, never the secret part. */
export function maskUrl(value: string): string {
  try {
    const url = new URL(value);
    const [first, ...rest] = url.pathname.split('/').filter(Boolean);
    const hidden = rest.length > 0 || url.search ? '/••••' : '';
    return `${url.origin}${first ? `/${first}` : ''}${hidden}`;
  } catch {
    return '••••';
  }
}

/** Hex HMAC-SHA256 of `<timestamp>.<body>`; n8n recomputes it to check the sender. */
export function sign(secret: string, timestamp: number, body: string): string {
  return createHmac('sha256', secret).update(`${timestamp}.${body}`).digest('hex');
}

export interface TriggerPayload {
  event: 'trigger';
  trigger: string;
  message: string | null;
  guild: { id: string; name: string };
  channel: { id: string; name: string } | null;
  user: { id: string; username: string; displayName: string };
  bot: string;
  sentAt: string;
}

export type SendResult =
  | { ok: true; status: number; reply: string | null }
  | { ok: false; reason: 'status'; status: number }
  | { ok: false; reason: 'timeout' | 'network' };

/** A short text answer from the endpoint: plain text, or a JSON `message` field. */
async function readReply(response: Response): Promise<string | null> {
  const type = response.headers.get('content-type') ?? '';
  try {
    if (type.includes('application/json')) {
      const data = await response.json();
      const message =
        data && typeof data === 'object' && 'message' in data ? data.message : undefined;
      return typeof message === 'string' && message.trim()
        ? message.trim().slice(0, REPLY_MAX)
        : null;
    }
    if (type.startsWith('text/plain')) {
      const text = (await response.text()).trim();
      return text ? text.slice(0, REPLY_MAX) : null;
    }
  } catch {
    // An unreadable body does not make the call fail.
  }
  return null;
}

/**
 * POSTs the payload as JSON, signed. No redirects (a redirect could lead
 * the request elsewhere) and no retries: the admin sees the result and can
 * send again.
 */
export async function send(
  url: string,
  payload: TriggerPayload,
  options: { secret: string; userAgent: string; now?: () => number; fetch?: typeof fetch },
): Promise<SendResult> {
  const body = JSON.stringify(payload);
  const timestamp = Math.floor((options.now ?? Date.now)() / 1000);
  try {
    const response = await (options.fetch ?? fetch)(url, {
      method: 'POST',
      redirect: 'error',
      signal: AbortSignal.timeout(TIMEOUT_MS),
      headers: {
        'content-type': 'application/json',
        'user-agent': options.userAgent,
        [TIMESTAMP_HEADER]: String(timestamp),
        [SIGNATURE_HEADER]: `sha256=${sign(options.secret, timestamp, body)}`,
      },
      body,
    });
    if (!response.ok) return { ok: false, reason: 'status', status: response.status };
    return { ok: true, status: response.status, reply: await readReply(response) };
  } catch (error) {
    const name = error instanceof Error ? error.name : '';
    return { ok: false, reason: name === 'TimeoutError' ? 'timeout' : 'network' };
  }
}
