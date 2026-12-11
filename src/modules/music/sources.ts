/** Where a track comes from. YouTube Music tracks play from YouTube. */
export type SourceName = 'youtube' | 'soundcloud' | 'youtube-music';

/** The `sumber` option of /play. */
export type SourceChoice = 'auto' | SourceName;

export const SOURCE_LABEL: Record<SourceName, string> = {
  youtube: 'YouTube',
  soundcloud: 'SoundCloud',
  'youtube-music': 'YouTube Music',
};

/** What /play should look up. */
export type Lookup =
  | { kind: 'url'; url: string; source: SourceName; playlist: boolean }
  /** Tried in order: the next source is used when one finds nothing or fails. */
  | { kind: 'search'; query: string; sources: readonly SourceName[] }
  | { kind: 'invalid'; reason: 'empty' | 'link' };

const PREFIXES: Record<string, SourceName> = {
  yt: 'youtube',
  sc: 'soundcloud',
  ytm: 'youtube-music',
};

/** Only these hosts are passed to yt-dlp, so a link can never point it at another site or a local file. */
const HOSTS: Record<string, SourceName> = {
  'youtube.com': 'youtube',
  'www.youtube.com': 'youtube',
  'm.youtube.com': 'youtube',
  'youtu.be': 'youtube',
  'music.youtube.com': 'youtube-music',
  'soundcloud.com': 'soundcloud',
  'www.soundcloud.com': 'soundcloud',
  'm.soundcloud.com': 'soundcloud',
  'on.soundcloud.com': 'soundcloud',
};

const AUTO: readonly SourceName[] = ['youtube', 'soundcloud'];

/**
 * Reads the /play text: a link, or a search with an optional `sc`/`yt`/`ytm`
 * prefix ("sc lofi beats"). A `sumber` other than `auto` wins over the prefix.
 */
export function parseLookup(input: string, choice: SourceChoice = 'auto'): Lookup {
  let text = input.trim();
  let prefixed: SourceName | null = null;
  const match = /^(ytm|yt|sc)\s+(\S[\s\S]*)$/i.exec(text);
  if (match?.[1] && match[2]) {
    prefixed = PREFIXES[match[1].toLowerCase()] ?? null;
    text = match[2].trim();
  }
  // Discord users wrap links in <> to hide the preview.
  const unwrapped = /^<(\S+)>$/.exec(text)?.[1] ?? text;
  if (/^[a-z][a-z0-9+.-]*:\/\//i.test(unwrapped)) return parseLink(unwrapped);
  if (text.length === 0) return { kind: 'invalid', reason: 'empty' };
  const source = choice !== 'auto' ? choice : prefixed;
  return { kind: 'search', query: text, sources: source ? [source] : AUTO };
}

function parseLink(text: string): Lookup {
  let url: URL;
  try {
    url = new URL(text);
  } catch {
    return { kind: 'invalid', reason: 'link' };
  }
  const source = HOSTS[url.hostname.toLowerCase()];
  if (
    !source ||
    (url.protocol !== 'https:' && url.protocol !== 'http:') ||
    url.username ||
    url.password ||
    url.port
  ) {
    return { kind: 'invalid', reason: 'link' };
  }
  const playlist =
    source === 'soundcloud' ? /\/sets\//.test(url.pathname) : url.pathname === '/playlist';
  return { kind: 'url', url: url.toString(), source, playlist };
}
