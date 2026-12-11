import type { CommandOption, OptionType } from './types.js';

/** A prefix argument that passed syntax checks but is not yet resolved to a Discord object. */
export type RawArgument =
  | { type: 'string'; value: string }
  | { type: 'integer' | 'number'; value: number }
  | { type: 'boolean'; value: boolean }
  | { type: 'user' | 'role' | 'channel'; id: string };

export type ParseResult =
  { ok: true; args: Map<string, RawArgument> } | { ok: false; error: string };

export interface Invocation {
  /** Lower-cased command name (or alias) after the prefix. */
  name: string;
  /** Remaining text after the name, untouched. */
  rest: string;
}

/** Splits `!name rest...`; returns null when the message is not a prefix command. */
export function parseInvocation(content: string, prefix: string): Invocation | null {
  if (!prefix || !content.startsWith(prefix)) return null;
  return parseCommandText(content.slice(prefix.length));
}

/** Splits "name rest of line" without a prefix (used after a bot mention). */
export function parseCommandText(text: string): Invocation | null {
  const match = /^(\S+)\s*([\s\S]*)$/.exec(text.trimStart());
  if (!match?.[1]) return null;
  return { name: match[1].toLowerCase(), rest: match[2] ?? '' };
}

/** Takes the next whitespace-separated token (double quotes group words). */
export function nextToken(input: string): { token: string; rest: string } | null {
  const text = input.trimStart();
  if (text.length === 0) return null;
  if (text.startsWith('"')) {
    const end = text.indexOf('"', 1);
    if (end > 0) return { token: text.slice(1, end), rest: text.slice(end + 1) };
  }
  const match = /^(\S+)([\s\S]*)$/.exec(text);
  return match?.[1] ? { token: match[1], rest: match[2] ?? '' } : null;
}

const MENTION_PATTERNS: Record<'user' | 'role' | 'channel', RegExp> = {
  user: /^(?:<@!?(\d{17,20})>|(\d{17,20}))$/,
  role: /^(?:<@&(\d{17,20})>|(\d{17,20}))$/,
  channel: /^(?:<#(\d{17,20})>|(\d{17,20}))$/,
};

const TRUE_WORDS = new Set(['true', 'yes', 'y', 'on', 'ya', '1']);
const FALSE_WORDS = new Set(['false', 'no', 'n', 'off', 'tidak', '0']);

const TYPE_LABEL: Record<OptionType, string> = {
  string: 'teks',
  integer: 'bilangan bulat',
  number: 'angka',
  boolean: 'ya/tidak',
  user: 'mention user',
  role: 'mention role',
  channel: 'mention channel',
};

function convert(option: CommandOption, token: string): RawArgument | string {
  switch (option.type) {
    case 'string': {
      if (option.maxLength !== undefined && token.length > option.maxLength) {
        return `maksimal ${option.maxLength} karakter`;
      }
      if (option.choices && !option.choices.some((choice) => String(choice.value) === token)) {
        return `pilihan: ${option.choices.map((choice) => choice.value).join(', ')}`;
      }
      return { type: 'string', value: token };
    }
    case 'integer':
    case 'number': {
      const value = Number(token.replace(',', '.'));
      if (!Number.isFinite(value) || (option.type === 'integer' && !Number.isInteger(value))) {
        return `harus ${TYPE_LABEL[option.type]}`;
      }
      if (option.minValue !== undefined && value < option.minValue)
        return `minimal ${option.minValue}`;
      if (option.maxValue !== undefined && value > option.maxValue)
        return `maksimal ${option.maxValue}`;
      if (option.choices && !option.choices.some((choice) => choice.value === value)) {
        return `pilihan: ${option.choices.map((choice) => choice.value).join(', ')}`;
      }
      return { type: option.type, value };
    }
    case 'boolean': {
      const word = token.toLowerCase();
      if (TRUE_WORDS.has(word)) return { type: 'boolean', value: true };
      if (FALSE_WORDS.has(word)) return { type: 'boolean', value: false };
      return 'harus ya/tidak';
    }
    case 'user':
    case 'role':
    case 'channel': {
      const match = MENTION_PATTERNS[option.type].exec(token);
      const id = match?.[1] ?? match?.[2];
      return id ? { type: option.type, id } : `harus ${TYPE_LABEL[option.type]}`;
    }
  }
}

const NUMERIC = /^-?\d+(\.\d+)?$/;

/**
 * Maps prefix text onto option definitions in order. The last string option
 * swallows the rest of the text, so `!announce hello world` works without quotes.
 * Options marked `slashOnly` are left out.
 */
export function parseArguments(rest: string, definitions: readonly CommandOption[]): ParseResult {
  const options = definitions.filter((option) => !option.slashOnly);
  const args = new Map<string, RawArgument>();
  let remaining = rest;
  for (const [index, option] of options.entries()) {
    const isLast = index === options.length - 1;
    const before = remaining;
    let token: string | null;
    if (isLast && option.type === 'string' && !option.choices) {
      const text = remaining.trim();
      token = text.length > 0 ? text : null;
      remaining = '';
    } else {
      const next = nextToken(remaining);
      token = next?.token ?? null;
      remaining = next?.rest ?? '';
    }
    if (token === null) {
      if (option.required) return { ok: false, error: `\`${option.name}\` wajib diisi` };
      continue;
    }
    const converted = convert(option, token);
    if (typeof converted === 'string') {
      // An optional number/boolean/mention that doesn't match is simply skipped, so
      // "!ban @user spam" works when an optional "days" option sits before the reason.
      // A number that is out of range is still an error: it was clearly meant for this option.
      const numeric = option.type === 'integer' || option.type === 'number';
      if (
        !option.required &&
        option.type !== 'string' &&
        !isLast &&
        !(numeric && NUMERIC.test(token))
      ) {
        remaining = before;
        continue;
      }
      return { ok: false, error: `\`${option.name}\` ${converted}` };
    }
    args.set(option.name, converted);
  }
  if (remaining.trim().length > 0) {
    return { ok: false, error: `argumen berlebih: \`${remaining.trim().slice(0, 50)}\`` };
  }
  return { ok: true, args };
}

/** `!name <required> [optional]` */
export function formatUsage(
  prefix: string,
  name: string,
  options: readonly CommandOption[] = [],
): string {
  const parts = options
    .filter((option) => !option.slashOnly)
    .map((option) => (option.required ? `<${option.name}>` : `[${option.name}]`));
  return [`${prefix}${name}`, ...parts].join(' ');
}
