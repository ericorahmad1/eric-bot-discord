import { componentId, infoEmbed, type BotConfig } from '#core';
import {
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  escapeMarkdown,
  type EmbedBuilder,
} from 'discord.js';
import type { SkipStopOutcome } from './control.js';
import { SOURCE_LABEL } from './sources.js';
import { formatDuration, LOOP_LABEL, type LoopMode, type QueueItem, type Track } from './track.js';

export const MODULE = 'music';
export const BUTTON = { pause: 'pause', skip: 'skip', stop: 'stop', loop: 'loop' } as const;

/** What the views need to know about a player. */
export interface PlayerView {
  current: QueueItem | null;
  upcoming: readonly QueueItem[];
  loop: LoopMode;
  volume: number;
  paused: boolean;
  positionMs: number;
}

/** Title as a link, safe for markdown and short enough for a list. */
export function trackLink(track: Track, max = 80): string {
  const title = track.title.length > max ? `${track.title.slice(0, max - 1)}…` : track.title;
  const safe = escapeMarkdown(title).replace(/[[\]]/g, '');
  return `[${safe}](${track.url})`;
}

function progressBar(positionMs: number, durationMs: number | null, width = 14): string {
  if (!durationMs) return formatDuration(positionMs);
  const ratio = Math.min(1, Math.max(0, positionMs / durationMs));
  const at = Math.min(width - 1, Math.floor(ratio * width));
  const bar = Array.from({ length: width }, (_, i) => (i === at ? '🔘' : '▬')).join('');
  return `${bar} ${formatDuration(positionMs)} / ${formatDuration(durationMs)}`;
}

function footer(view: PlayerView): string {
  return `Volume ${view.volume}% · Ulang: ${LOOP_LABEL[view.loop]} · Antrean: ${view.upcoming.length} lagu`;
}

/** The message posted when a track starts, or shown by /nowplaying (with progress). */
export function nowPlayingEmbed(
  config: Pick<BotConfig, 'embedColor'>,
  view: PlayerView,
  withProgress: boolean,
): EmbedBuilder {
  const item = view.current;
  const embed = infoEmbed(config, view.paused ? '⏸️ Dijeda' : '🎶 Sedang diputar');
  if (!item) return embed.setDescription('Tidak ada lagu yang sedang diputar.');
  const { track } = item;
  const lines = [`**${trackLink(track, 200)}**`];
  if (withProgress) lines.push(progressBar(view.positionMs, track.durationMs));
  embed
    .setDescription(lines.join('\n'))
    .addFields(
      { name: 'Durasi', value: formatDuration(track.durationMs, track.live), inline: true },
      { name: 'Diminta oleh', value: `<@${item.requesterId}>`, inline: true },
      { name: 'Sumber', value: SOURCE_LABEL[track.source], inline: true },
    );
  if (track.author) embed.setAuthor({ name: track.author.slice(0, 256) });
  if (track.thumbnail) embed.setThumbnail(track.thumbnail);
  const next = view.upcoming[0];
  if (next) embed.addFields({ name: 'Berikutnya', value: trackLink(next.track) });
  return embed.setFooter({ text: footer(view) });
}

export function playerButtons(view: Pick<PlayerView, 'paused' | 'loop'>) {
  return new ActionRowBuilder<ButtonBuilder>().addComponents(
    new ButtonBuilder()
      .setCustomId(componentId(MODULE, BUTTON.pause))
      .setEmoji(view.paused ? '▶️' : '⏸️')
      .setLabel(view.paused ? 'Lanjut' : 'Jeda')
      .setStyle(ButtonStyle.Secondary),
    new ButtonBuilder()
      .setCustomId(componentId(MODULE, BUTTON.skip))
      .setEmoji('⏭️')
      .setLabel('Lewati')
      .setStyle(ButtonStyle.Secondary),
    new ButtonBuilder()
      .setCustomId(componentId(MODULE, BUTTON.stop))
      .setEmoji('⏹️')
      .setLabel('Stop')
      .setStyle(ButtonStyle.Danger),
    new ButtonBuilder()
      .setCustomId(componentId(MODULE, BUTTON.loop))
      .setEmoji('🔁')
      .setLabel(`Ulang: ${LOOP_LABEL[view.loop]}`)
      .setStyle(view.loop === 'off' ? ButtonStyle.Secondary : ButtonStyle.Primary),
  );
}

export const QUEUE_PAGE_SIZE = 10;

export function queuePageCount(view: PlayerView): number {
  return Math.max(1, Math.ceil(view.upcoming.length / QUEUE_PAGE_SIZE));
}

export function queueEmbed(
  config: Pick<BotConfig, 'embedColor'>,
  view: PlayerView,
  page: number,
): EmbedBuilder {
  const pages = queuePageCount(view);
  const index = Math.min(Math.max(1, page), pages);
  const embed = infoEmbed(config, '📜 Antrean');
  const lines: string[] = [];
  if (view.current) {
    const { track } = view.current;
    lines.push(
      `**Sedang diputar:** ${trackLink(track)} \`${formatDuration(view.positionMs)} / ${formatDuration(track.durationMs, track.live)}\``,
      '',
    );
  }
  const start = (index - 1) * QUEUE_PAGE_SIZE;
  const slice = view.upcoming.slice(start, start + QUEUE_PAGE_SIZE);
  if (slice.length === 0) lines.push('_Belum ada lagu berikutnya._');
  slice.forEach((item, i) => {
    lines.push(
      `\`${start + i + 1}.\` ${trackLink(item.track, 60)} \`${formatDuration(item.track.durationMs)}\` <@${item.requesterId}>`,
    );
  });
  const known = view.upcoming.reduce((sum, item) => sum + (item.track.durationMs ?? 0), 0);
  return embed.setDescription(lines.join('\n')).setFooter({
    text: `Halaman ${index}/${pages} · ${view.upcoming.length} lagu · total ±${formatDuration(known)} · Ulang: ${LOOP_LABEL[view.loop]}`,
  });
}

/**
 * The answer to /skip, /stop and their buttons. `who` is the caller's display
 * name for button clicks (the message is not tied to a command), else null.
 * `private` answers go only to the caller.
 */
export function skipStopText(
  action: 'skip' | 'stop',
  outcome: SkipStopOutcome,
  who: string | null,
): { text: string; private: boolean } {
  const name = who === null ? null : `**${escapeMarkdown(who)}**`;
  const song = outcome.current ? trackLink(outcome.current.track) : 'lagu';
  if (outcome.kind === 'vote') {
    const tally = `**${outcome.count}/${outcome.needed}** suara`;
    if (outcome.already) {
      return {
        text: `Suaramu sudah dihitung (${tally}). Tunggu pendengar lain ikut vote.`,
        private: true,
      };
    }
    const voter = name ?? 'Seseorang';
    const text =
      action === 'skip'
        ? `🗳️ ${voter} ingin melewati ${song}: ${tally}. Pendengar lain bisa ikut vote dengan \`/skip\` atau tombol ⏭️.`
        : `🗳️ ${voter} ingin menghentikan musik: ${tally}. Pendengar lain bisa ikut vote dengan \`/stop\` atau tombol ⏹️.`;
    return { text, private: false };
  }
  const passed = outcome.vote ? ` Vote lolos (${outcome.vote.count}/${outcome.vote.needed}).` : '';
  if (action === 'skip') {
    const text = name
      ? `⏭️ ${name} melewati ${song}.`
      : `⏭️ ${outcome.current ? song : 'Lagu'} dilewati.`;
    return { text: text + passed, private: false };
  }
  const text = name
    ? `⏹️ ${name} menghentikan musik dan mengosongkan antrean.`
    : '⏹️ Musik dihentikan dan antrean dikosongkan.';
  return { text: text + passed, private: false };
}
