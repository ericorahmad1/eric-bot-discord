import { ApiError, GoogleGenAI } from '@google/genai';

/** One message of a conversation sent to the model. */
export interface LlmMessage {
  role: 'user' | 'assistant';
  content: string;
}

export interface LlmRequest {
  system: string;
  messages: readonly LlmMessage[];
  maxOutputTokens: number;
}

export interface LlmResult {
  text: string;
  /** Total tokens billed for the request (input + output), 0 when unknown. */
  usage: number;
}

/** SPEC §11: the module talks to the model only through this interface. */
export interface LlmProvider {
  generate(request: LlmRequest): Promise<LlmResult>;
}

/**
 * Why a request failed, in words the module can act on:
 * - busy: rate limit or quota of the API key (HTTP 429)
 * - blocked: the model refused (safety) or returned nothing
 * - auth: the API key or model name is wrong (HTTP 400/401/403/404)
 * - unavailable: Google's side is down or slow (HTTP 5xx, timeout)
 */
export type LlmErrorKind = 'busy' | 'blocked' | 'auth' | 'unavailable';

export class LlmError extends Error {
  constructor(
    readonly kind: LlmErrorKind,
    message: string,
  ) {
    super(message);
    this.name = 'LlmError';
  }
}

export function classifyLlmError(error: unknown): LlmError {
  if (error instanceof LlmError) return error;
  if (error instanceof ApiError) {
    if (error.status === 429) return new LlmError('busy', error.message);
    if ([400, 401, 403, 404].includes(error.status)) return new LlmError('auth', error.message);
    return new LlmError('unavailable', error.message);
  }
  return new LlmError('unavailable', error instanceof Error ? error.message : String(error));
}

/**
 * Gemini wants the history to start with the user and alternate roles; the
 * stored memory can break both (a failed answer, two questions in a row).
 */
export function toGeminiContents(messages: readonly LlmMessage[]) {
  const contents: { role: 'user' | 'model'; parts: { text: string }[] }[] = [];
  for (const message of messages) {
    const role = message.role === 'assistant' ? 'model' : 'user';
    if (contents.length === 0 && role === 'model') continue;
    const last = contents.at(-1);
    if (last?.role === role) last.parts.push({ text: message.content });
    else contents.push({ role, parts: [{ text: message.content }] });
  }
  return contents;
}

const REQUEST_TIMEOUT_MS = 60_000;

export class GeminiProvider implements LlmProvider {
  private readonly client: GoogleGenAI;

  constructor(
    apiKey: string,
    private readonly model: string,
  ) {
    this.client = new GoogleGenAI({ apiKey, httpOptions: { timeout: REQUEST_TIMEOUT_MS } });
  }

  async generate(request: LlmRequest): Promise<LlmResult> {
    const contents = toGeminiContents(request.messages);
    if (contents.length === 0) throw new LlmError('blocked', 'nothing to send');
    let response;
    try {
      response = await this.client.models.generateContent({
        model: this.model,
        contents,
        config: {
          systemInstruction: request.system,
          maxOutputTokens: request.maxOutputTokens,
        },
      });
    } catch (error) {
      throw classifyLlmError(error);
    }
    const text = response.text?.trim() ?? '';
    if (!text) {
      const reason =
        response.promptFeedback?.blockReason ?? response.candidates?.[0]?.finishReason ?? 'empty';
      throw new LlmError('blocked', `no text (${String(reason)})`);
    }
    return { text, usage: response.usageMetadata?.totalTokenCount ?? 0 };
  }
}
