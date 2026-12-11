import { chunkText } from '#core';
import type { Guild } from 'discord.js';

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
