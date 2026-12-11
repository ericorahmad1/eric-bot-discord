import { parseDuration } from '#core';

const MINUTE_MS = 60_000;
const DAY_MS = 86_400_000;

/** A relative reminder must be at least this far away. */
export const MIN_DELAY_MS = MINUTE_MS;
/** No reminder further away than this. */
export const MAX_AHEAD_MS = 365 * DAY_MS;
/** Time used when only a day is given ("besok", "25/12"). */
export const DEFAULT_HOUR = 9;

export type WhenResult =
  { ok: true; at: number } | { ok: false; reason: 'format' | 'past' | 'too-soon' | 'too-far' };

/** Every number needs a unit, so "10m 2 gelas" is not read as 12 minutes. */
const STRICT_DURATION = /^(?:\d+\s*(?:detik|menit|jam|hari|s|m|h|j|d)\s*)+$/;
const DAY_WORD = /^(hari ini|besok|lusa)(?:\s+|$)/;
const DATE = /^(\d{1,2})[/-](\d{1,2})(?:[/-](\d{4}|\d{2}))?(?:\s+|$)/;
const TIME = /^(?:(jam|pukul)\s*)?(\d{1,2})(?:[:.](\d{2}))?$/;

interface Parts {
  year: number;
  month: number;
  day: number;
  hour: number;
  minute: number;
}

/** Wall-clock parts of an instant in a time zone. */
function partsIn(instant: number, timeZone: string): Parts {
  const values: Record<string, number> = {};
  for (const part of new Intl.DateTimeFormat('en-US', {
    timeZone,
    hourCycle: 'h23',
    year: 'numeric',
    month: 'numeric',
    day: 'numeric',
    hour: 'numeric',
    minute: 'numeric',
  }).formatToParts(instant)) {
    if (part.type !== 'literal') values[part.type] = Number(part.value);
  }
  return {
    year: values.year!,
    month: values.month!,
    day: values.day!,
    hour: values.hour!,
    minute: values.minute!,
  };
}

/** The instant at which the wall clock in `timeZone` shows these parts. */
function instantOf(parts: Parts, timeZone: string): number {
  const asUtc = Date.UTC(parts.year, parts.month - 1, parts.day, parts.hour, parts.minute);
  const offsetAt = (instant: number) => {
    const p = partsIn(instant, timeZone);
    return (
      Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute) -
      Math.floor(instant / MINUTE_MS) * MINUTE_MS
    );
  };
  const first = asUtc - offsetAt(asUtc);
  return asUtc - offsetAt(first);
}

/** Adds whole days to a calendar date. */
function addDays(parts: Parts, days: number): Parts {
  const date = new Date(Date.UTC(parts.year, parts.month - 1, parts.day + days));
  return {
    ...parts,
    year: date.getUTCFullYear(),
    month: date.getUTCMonth() + 1,
    day: date.getUTCDate(),
  };
}

function isRealDate(year: number, month: number, day: number): boolean {
  const date = new Date(Date.UTC(year, month - 1, day));
  return (
    date.getUTCFullYear() === year && date.getUTCMonth() === month - 1 && date.getUTCDate() === day
  );
}

function withinRange(at: number, now: number): WhenResult {
  if (at - now > MAX_AHEAD_MS) return { ok: false, reason: 'too-far' };
  return { ok: true, at };
}

/** Falls back to Asia/Jakarta when a stored zone is not valid. */
function safeZone(timeZone: string): string {
  try {
    new Intl.DateTimeFormat('en-US', { timeZone });
    return timeZone;
  } catch {
    return 'Asia/Jakarta';
  }
}

/**
 * Reads when a reminder should fire. Accepts a duration ("10m", "2j",
 * "1h30m", "3 hari"), a time ("21:00", "jam 9", "pukul 7.30"; tomorrow when it
 * has passed), a day word with an optional time ("besok", "lusa 08:00",
 * "hari ini 21:00") or a date ("25/12", "25/12 08:00", "1-1-2027 10:00"; next
 * year when it has passed and no year is given). A day without a time means
 * 09:00. Times are in `timeZone`.
 */
export function parseWhen(text: string, now: number, timeZone: string): WhenResult {
  const input = text.trim().toLowerCase().replace(/\s+/g, ' ');
  if (input.length === 0) return { ok: false, reason: 'format' };

  if (STRICT_DURATION.test(input)) {
    const ms = parseDuration(input);
    if (ms === null) return { ok: false, reason: 'format' };
    if (ms < MIN_DELAY_MS) return { ok: false, reason: 'too-soon' };
    return withinRange(now + ms, now);
  }

  const zone = safeZone(timeZone);
  const today = partsIn(now, zone);
  let rest = input;
  let day: Parts | null = null;
  let yearGiven = false;

  const word = DAY_WORD.exec(rest);
  const date = word ? null : DATE.exec(rest);
  if (word) {
    const dayWord = word[1];
    day = addDays(today, dayWord === 'besok' ? 1 : dayWord === 'lusa' ? 2 : 0);
    rest = rest.slice(word[0].length);
  } else if (date) {
    const dayOfMonth = Number(date[1]);
    const month = Number(date[2]);
    const rawYear = date[3];
    yearGiven = rawYear !== undefined;
    const year =
      rawYear === undefined ? today.year : Number(rawYear) + (rawYear.length === 2 ? 2000 : 0);
    if (!isRealDate(year, month, dayOfMonth)) return { ok: false, reason: 'format' };
    day = { year, month, day: dayOfMonth, hour: 0, minute: 0 };
    rest = rest.slice(date[0].length);
  }

  let hour = DEFAULT_HOUR;
  let minute = 0;
  if (rest.length > 0) {
    const time = TIME.exec(rest);
    if (!time) return { ok: false, reason: 'format' };
    // A bare hour ("9") is only a time after a day or "jam"/"pukul".
    if (!day && !time[1] && time[3] === undefined) return { ok: false, reason: 'format' };
    hour = Number(time[2]);
    minute = time[3] === undefined ? 0 : Number(time[3]);
    if (hour > 23 || minute > 59) return { ok: false, reason: 'format' };
  } else if (!day) {
    return { ok: false, reason: 'format' };
  }

  if (!day) {
    // Only a time: today, or tomorrow when it has passed.
    let at = instantOf({ ...today, hour, minute }, zone);
    if (at <= now) at = instantOf({ ...addDays(today, 1), hour, minute }, zone);
    return withinRange(at, now);
  }

  let at = instantOf({ ...day, hour, minute }, zone);
  if (at <= now) {
    if (!date || yearGiven) return { ok: false, reason: 'past' };
    // 29/02 has no next-year twin in most years.
    if (!isRealDate(day.year + 1, day.month, day.day)) return { ok: false, reason: 'past' };
    at = instantOf({ ...day, year: day.year + 1, hour, minute }, zone);
  }
  return withinRange(at, now);
}

/**
 * Splits prefix text such as "besok 09:00 minum obat" into the time and the
 * message, taking the longest leading words (up to 4) that read as a time.
 */
export function splitWhen(
  text: string,
  now: number,
  timeZone: string,
): { when: string; content: string } | null {
  const words = text.trim().split(/\s+/);
  for (let count = Math.min(4, words.length - 1); count >= 1; count--) {
    const when = words.slice(0, count).join(' ');
    const result = parseWhen(when, now, timeZone);
    // A time that is too soon, too far or past is still a time: report that.
    if (result.ok || result.reason !== 'format')
      return { when, content: words.slice(count).join(' ') };
  }
  return null;
}
