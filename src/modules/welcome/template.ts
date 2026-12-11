import { escapeMarkdown } from 'discord.js';
import type { WelcomeSettings } from './settings.js';

export type MessageKind = 'welcome' | 'goodbye' | 'dm';

/** Default texts, used until an admin saves their own with `/welcome pesan`. */
export const DEFAULT_TEXT: Readonly<Record<MessageKind, string>> = {
  welcome: 'Selamat datang {user} di **{server}**! Kamu member ke-{jumlah}.',
  goodbye: '**{nama}** telah meninggalkan **{server}**. Sampai jumpa lagi!',
  dm: 'Halo {nama}, selamat datang di **{server}**! Jangan lupa baca peraturan server, ya.',
};

/** Shown in `/welcome lihat` and the command description. */
export const PLACEHOLDER_HELP =
  '`{user}` mention member · `{nama}` nama member · `{server}` nama server · `{jumlah}` jumlah member · `\\n` baris baru';

const TEXT_KEY = {
  welcome: 'welcomeText',
  goodbye: 'goodbyeText',
  dm: 'dmText',
} as const satisfies Record<MessageKind, keyof WelcomeSettings>;

export function textKey(kind: MessageKind): (typeof TEXT_KEY)[MessageKind] {
  return TEXT_KEY[kind];
}

/** The text to use for a kind: the guild's own, or the default. */
export function textFor(settings: WelcomeSettings, kind: MessageKind): string {
  return settings[TEXT_KEY[kind]] ?? DEFAULT_TEXT[kind];
}

export interface TemplateValues {
  userId: string;
  /** Display name of the member. */
  name: string;
  server: string;
  memberCount: number;
}

/**
 * Fills `{user}`, `{nama}`, `{server}` and `{jumlah}` (any case) and turns a
 * typed `\n` into a line break. Names are escaped so `_` or `*` in a username
 * cannot break the formatting. Unknown `{words}` are left as they are.
 */
export function renderTemplate(text: string, values: TemplateValues): string {
  return text
    .replace(/\\n/g, '\n')
    .replace(/\{(user|nama|server|jumlah)\}/gi, (_, key: string) => {
      switch (key.toLowerCase()) {
        case 'user':
          return `<@${values.userId}>`;
        case 'nama':
          return escapeMarkdown(values.name);
        case 'server':
          return escapeMarkdown(values.server);
        default:
          return values.memberCount.toLocaleString('id-ID');
      }
    })
    .trim();
}
