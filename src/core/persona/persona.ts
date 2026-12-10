import type { BotConfig } from '../config/bot-config.js';

/**
 * How the bot talks to people (SPEC §4, "Persona"). Pure functions, so every
 * module can address users the same way and tests need no Discord objects.
 */

export interface Addressee {
  id: string;
  displayName: string;
}

/** The word the bot uses for this person: the owner title (e.g. "Tuan") for owners, else their display name. */
export function addressFor(
  person: Addressee,
  ownerIds: readonly string[],
  persona: Pick<BotConfig['persona'], 'ownerTitle'>,
): string {
  if (persona.ownerTitle && ownerIds.includes(person.id)) return persona.ownerTitle;
  return person.displayName;
}

/** Hour of day (0-23) in an IANA time zone. */
export function hourIn(now: Date, timeZone: string): number {
  const hour = new Intl.DateTimeFormat('en-US', { hour: 'numeric', hourCycle: 'h23', timeZone })
    .formatToParts(now)
    .find((part) => part.type === 'hour')?.value;
  return Number(hour ?? now.getUTCHours());
}

/** Indonesian greeting for the time of day: pagi 04-10, siang 11-14, sore 15-17, malam 18-03. */
export function timeOfDayGreeting(now: Date, timeZone: string): string {
  const hour = hourIn(now, timeZone);
  if (hour >= 4 && hour < 11) return 'Selamat pagi';
  if (hour >= 11 && hour < 15) return 'Selamat siang';
  if (hour >= 15 && hour < 18) return 'Selamat sore';
  return 'Selamat malam';
}

export function isValidTimeZone(timeZone: string): boolean {
  try {
    new Intl.DateTimeFormat('en-US', { timeZone });
    return true;
  } catch {
    return false;
  }
}

export interface GreetingInput {
  addressAs: string;
  botName: string;
  /** `!help`, or null when prefix commands are off in this guild. */
  prefixHelp: string | null;
  now: Date;
  timeZone: string;
  /** Returns an index in [0, count); injectable for tests. */
  pick?: (count: number) => number;
}

type Opener = (greet: string, who: string, bot: string) => string;
const FIRST_OPENER: Opener = (greet, who) => `${greet}, ${who}! Ada yang bisa saya bantu?`;
const OPENERS: readonly Opener[] = [
  FIRST_OPENER,
  (greet, who, bot) => `${greet}, ${who}. ${bot} siap membantu.`,
  (greet, who) => `Hadir, ${who}! ${greet}.`,
  (greet, who) => `${greet}, ${who}. Saya di sini kalau dibutuhkan.`,
];

/** Reply for a mention without a command. */
export function mentionGreeting(input: GreetingInput): string {
  const pick = input.pick ?? ((count: number) => Math.floor(Math.random() * count));
  const greet = timeOfDayGreeting(input.now, input.timeZone);
  const opener = OPENERS[pick(OPENERS.length) % OPENERS.length] ?? FIRST_OPENER;
  const help = input.prefixHelp ? `\`/help\` atau \`${input.prefixHelp}\`` : '`/help`';
  return `${opener(greet, input.addressAs, input.botName)}\nKetik ${help} untuk melihat perintah yang tersedia.`;
}

/**
 * If the message starts with a mention of the bot, returns the text after it
 * (possibly empty). Otherwise null.
 */
export function stripBotMention(content: string, botId: string): string | null {
  const match = new RegExp(`^<@!?${botId}>\\s*`).exec(content);
  return match ? content.slice(match[0].length) : null;
}
