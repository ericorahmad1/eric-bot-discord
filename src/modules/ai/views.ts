import { chunkText, type AiMode } from '#core';
import type { Guild } from 'discord.js';
import { MEMORY } from './service.js';

/** What each memory mode means, for /aimode (SPEC §4). */
export const MODE_INFO: Record<AiMode, string> = {
  off: 'AI mati di server ini',
  stateless: 'tanpa ingatan: setiap pertanyaan dijawab tersendiri, kecuali membalas jawaban bot',
  short: `ingat ${MEMORY.short.turns} pesan terakhir per channel, dihapus setelah 24 jam`,
  persistent: `ingat ${MEMORY.persistent.turns} pesan terakhir per channel plus ringkasan, disimpan 90 hari`,
};

/** Long answers are split into at most this many messages. */
const MAX_MESSAGES = 4;

/** Splits an answer for Discord; anything past `MAX_MESSAGES` is cut with a note. */
export function answerChunks(text: string): string[] {
  const chunks = chunkText(text);
  if (chunks.length <= MAX_MESSAGES) return chunks;
  const kept = chunks.slice(0, MAX_MESSAGES);
  kept[MAX_MESSAGES - 1] = `${kept[MAX_MESSAGES - 1]!.slice(0, 1_970)}\n_(terpotong)_`;
  return kept;
}

/**
 * Turns raw mentions (`<@id>`, `<#id>`, `<@&id>`) into readable names before
 * the text reaches the model, so it never sees or repeats mention syntax.
 */
export function readableMentions(text: string, guild: Guild): string {
  return text
    .replace(/<@!?(\d{15,25})>/g, (_, id: string) => {
      const member = guild.members.cache.get(id);
      return `@${member?.displayName ?? 'seseorang'}`;
    })
    .replace(/<@&(\d{15,25})>/g, (_, id: string) => `@${guild.roles.cache.get(id)?.name ?? 'role'}`)
    .replace(
      /<#(\d{15,25})>/g,
      (_, id: string) => `#${guild.channels.cache.get(id)?.name ?? 'channel'}`,
    );
}
