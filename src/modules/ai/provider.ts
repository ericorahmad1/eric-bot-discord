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
  /** The model that answered, when the provider knows it. */
  model?: string;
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

/** How long one model may take before the next one is tried. */
export const MODEL_TIMEOUT_MS = 15_000;
/** The last model in the list gets longer: there is nothing left to fall back to. */
export const LAST_MODEL_TIMEOUT_MS = 60_000;

/** `GEMINI_MODEL`: one model or a comma-separated list, best first. */
export function parseModels(value: string): string[] {
  const models = value
    .split(',')
    .map((model) => model.trim())
    .filter((model) => model.length > 0);
  return [...new Set(models)];
}

export class GeminiProvider implements LlmProvider {
  private readonly client: GoogleGenAI;

  constructor(
    apiKey: string,
    readonly model: string,
    timeoutMs = LAST_MODEL_TIMEOUT_MS,
  ) {
    this.client = new GoogleGenAI({ apiKey, httpOptions: { timeout: timeoutMs } });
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
    return { text, usage: response.usageMetadata?.totalTokenCount ?? 0, model: this.model };
  }
}

/** How long a model that failed is skipped. A wrong model name is skipped longer. */
export const REST_MS: Record<Exclude<LlmErrorKind, 'blocked'>, number> = {
  busy: 2 * 60_000,
  unavailable: 2 * 60_000,
  auth: 30 * 60_000,
};

export interface NamedProvider {
  name: string;
  provider: LlmProvider;
}

/**
 * Tries models in order. A model that is busy, down or slow is skipped for a
 * while (`REST_MS`), so the next questions go straight to one that works.
 * A refusal (`blocked`) is about the content and is not retried elsewhere.
 */
export class FallbackProvider implements LlmProvider {
  private readonly restUntil = new Map<string, number>();

  constructor(
    private readonly providers: readonly NamedProvider[],
    private readonly onFallback: (from: string, error: LlmError) => void = () => undefined,
    private readonly now: () => number = Date.now,
  ) {
    if (providers.length === 0) throw new Error('FallbackProvider needs at least one model');
  }

  async generate(request: LlmRequest): Promise<LlmResult> {
    const now = this.now();
    const ready = this.providers.filter((entry) => (this.restUntil.get(entry.name) ?? 0) <= now);
    // When every model is resting, try them all anyway rather than fail without asking.
    const order = ready.length > 0 ? ready : this.providers;
    let failure: LlmError | null = null;
    for (const entry of order) {
      try {
        const result = await entry.provider.generate(request);
        this.restUntil.delete(entry.name);
        return { ...result, model: result.model ?? entry.name };
      } catch (error) {
        const llmError = classifyLlmError(error);
        if (llmError.kind === 'blocked') throw llmError;
        failure = llmError;
        this.restUntil.set(entry.name, this.now() + REST_MS[llmError.kind]);
        this.onFallback(entry.name, llmError);
      }
    }
    throw failure ?? new LlmError('unavailable', 'no model answered');
  }
}

/** Builds the chain from `GEMINI_MODEL`; every model but the last gets the short timeout. */
export function geminiChain(
  apiKey: string,
  models: readonly string[],
  onFallback?: (from: string, error: LlmError) => void,
): FallbackProvider {
  return new FallbackProvider(
    models.map((model, index) => ({
      name: model,
      provider: new GeminiProvider(
        apiKey,
        model,
        index === models.length - 1 ? LAST_MODEL_TIMEOUT_MS : MODEL_TIMEOUT_MS,
      ),
    })),
    onFallback,
  );
}
