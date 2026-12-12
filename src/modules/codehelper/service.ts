/** One suggestion per member per channel within this time. */
export const SUGGEST_COOLDOWN_MS = 5 * 60_000;
/** An unanswered suggestion is removed after this time. */
export const SUGGESTION_TTL_MS = 10 * 60_000;
const THREAD_NAME_MAX = 100;

const FENCE = /```([^\n`]*)\n([\s\S]*?)```/g;

export interface CodeBlock {
  /** Language after the opening fence, e.g. `ts`; empty when none. */
  language: string;
  lines: number;
}

/** The longest fenced code block in a message, or null when there is none. */
export function longestCodeBlock(content: string): CodeBlock | null {
  let best: CodeBlock | null = null;
  for (const match of content.matchAll(FENCE)) {
    const body = (match[2] ?? '').replace(/\n$/, '');
    const lines = body.length === 0 ? 0 : body.split('\n').length;
    if (!best || lines > best.lines) best = { language: (match[1] ?? '').trim(), lines };
  }
  return best;
}

/**
 * Thread name: the first line of text before the code, or "Kode <language>
 * dari <name>" when the message starts with the code.
 */
export function threadTitle(content: string, block: CodeBlock | null, author: string): string {
  const before = content.split('```')[0] ?? '';
  const first = before
    .split('\n')
    .map((line) => line.trim())
    .find((line) => line.length > 0);
  const fallback = `Kode${block?.language ? ` ${block.language}` : ''} dari ${author}`;
  return `💻 ${first ?? fallback}`.slice(0, THREAD_NAME_MAX);
}

/** Remembers recent suggestions so a member pasting several blocks gets one. */
export class SuggestCooldown {
  private readonly last = new Map<string, number>();

  constructor(private readonly now: () => number = Date.now) {}

  /** True (and records it) when this member may get a suggestion in this channel now. */
  take(channelId: string, userId: string): boolean {
    const key = `${channelId}:${userId}`;
    const at = this.last.get(key);
    const now = this.now();
    if (at !== undefined && now - at < SUGGEST_COOLDOWN_MS) return false;
    for (const [k, t] of this.last) if (now - t >= SUGGEST_COOLDOWN_MS) this.last.delete(k);
    this.last.set(key, now);
    return true;
  }
}
