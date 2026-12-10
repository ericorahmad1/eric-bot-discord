/** Discord's maximum timeout. */
export const MAX_TIMEOUT_MS = 28 * 24 * 60 * 60 * 1000;

const UNIT_MS: Record<string, number> = {
  s: 1_000,
  detik: 1_000,
  m: 60_000,
  menit: 60_000,
  h: 3_600_000,
  j: 3_600_000,
  jam: 3_600_000,
  d: 86_400_000,
  hari: 86_400_000,
};

const PART = /(\d+)\s*(detik|menit|jam|hari|s|m|h|j|d)?/gy;

/** Words that mean "remove the timeout". */
export const CLEAR_WORDS = ['0', 'lepas', 'hapus', 'off'];

/**
 * Parses "10m", "2j", "1d", "1h30m", "90" (minutes). Units: s/detik, m/menit,
 * h/j/jam, d/hari. Returns null when the text is not a duration.
 */
export function parseDuration(text: string): number | null {
  const input = text.trim().toLowerCase().replace(/\s+/g, '');
  if (input.length === 0) return null;
  PART.lastIndex = 0;
  let total = 0;
  let consumed = 0;
  let match: RegExpExecArray | null;
  while ((match = PART.exec(input)) !== null && match[0].length > 0) {
    total += Number(match[1]) * UNIT_MS[match[2] ?? 'm']!;
    consumed = PART.lastIndex;
  }
  return consumed === input.length ? total : null;
}

/** "1 hari 2 jam 30 menit". */
export function formatDuration(ms: number): string {
  const parts: string[] = [];
  let rest = Math.round(ms / 1000);
  for (const [unit, seconds] of [
    ['hari', 86_400],
    ['jam', 3_600],
    ['menit', 60],
    ['detik', 1],
  ] as const) {
    const amount = Math.floor(rest / seconds);
    rest -= amount * seconds;
    if (amount > 0) parts.push(`${amount} ${unit}`);
  }
  return parts.join(' ') || '0 detik';
}
