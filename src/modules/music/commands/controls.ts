import { defineCommand, errorEmbed, infoEmbed, type CommandContext } from '#core';
import { checkControl, requestSkipStop } from '../control.js';
import type { GuildPlayer } from '../player.js';
import { MusicRepository } from '../repository.js';
import { musicFor } from '../service.js';
import { LOOP_LABEL, type LoopMode } from '../track.js';
import { nowPlayingEmbed, queueEmbed, skipStopText, trackLink } from '../views.js';

const fail = (ctx: CommandContext, text: string) =>
  ctx.reply({ embeds: [errorEmbed(text)] }, { ephemeral: true });

const say = (ctx: CommandContext, text: string) =>
  ctx.reply({ embeds: [infoEmbed(ctx.botConfig, undefined, text)] });

/** Runs `act` when the caller may steer the music (in the bot's voice channel). */
async function withControl(
  ctx: CommandContext,
  act: (player: GuildPlayer) => Promise<void>,
): Promise<void> {
  const check = checkControl(ctx.module, ctx.guild, ctx.member);
  if (!check.ok) {
    await fail(ctx, check.text);
    return;
  }
  await act(check.player);
}

/** /skip and /stop: act at once, or add a vote (SPEC §10). */
const skipOrStop = (action: 'skip' | 'stop') => (ctx: CommandContext) =>
  withControl(ctx, async (player) => {
    const outcome = requestSkipStop(ctx.module, player, ctx, action);
    const answer = skipStopText(
      action,
      outcome,
      outcome.kind === 'vote' ? ctx.member.displayName : null,
    );
    await ctx.reply(
      { embeds: [infoEmbed(ctx.botConfig, undefined, answer.text)] },
      { ephemeral: answer.private },
    );
  });

export const skipCommand = defineCommand({
  name: 'skip',
  description: 'Lewati lagu yang sedang diputar',
  execute: skipOrStop('skip'),
});

export const stopCommand = defineCommand({
  name: 'stop',
  description: 'Hentikan musik dan kosongkan antrean',
  execute: skipOrStop('stop'),
});

export const pauseCommand = defineCommand({
  name: 'pause',
  description: 'Jeda lagu',
  execute: (ctx) =>
    withControl(ctx, async (player) => {
      if (player.paused) {
        await fail(ctx, 'Musik sudah dijeda. Lanjutkan dengan `/resume`.');
        return;
      }
      if (!player.pause()) {
        await fail(ctx, 'Lagu masih dimuat, coba sebentar lagi.');
        return;
      }
      void player.refresh();
      await say(ctx, '⏸️ Musik dijeda. Lanjutkan dengan `/resume`.');
    }),
});

export const resumeCommand = defineCommand({
  name: 'resume',
  description: 'Lanjutkan lagu yang dijeda',
  execute: (ctx) =>
    withControl(ctx, async (player) => {
      if (!player.resume()) {
        await fail(ctx, 'Musik tidak sedang dijeda.');
        return;
      }
      void player.refresh();
      await say(ctx, '▶️ Musik dilanjutkan.');
    }),
});

export const queueCommand = defineCommand({
  name: 'queue',
  description: 'Lihat antrean lagu',
  aliases: ['q'],
  options: [{ name: 'halaman', description: 'Nomor halaman', type: 'integer', minValue: 1 }],
  async execute(ctx) {
    const player = musicFor(ctx.module).get(ctx.guild.id);
    if (!player?.isPlaying) {
      await fail(ctx, 'Antrean kosong. Putar lagu dengan `/play`.');
      return;
    }
    await ctx.reply({
      embeds: [queueEmbed(ctx.botConfig, player.view(), ctx.options.getInteger('halaman') ?? 1)],
    });
  },
});

export const nowPlayingCommand = defineCommand({
  name: 'nowplaying',
  description: 'Lihat lagu yang sedang diputar',
  aliases: ['np'],
  async execute(ctx) {
    const player = musicFor(ctx.module).get(ctx.guild.id);
    if (!player?.isPlaying) {
      await fail(ctx, 'Tidak ada musik yang sedang diputar.');
      return;
    }
    await ctx.reply({ embeds: [nowPlayingEmbed(ctx.botConfig, player.view(), true)] });
  },
});

export const volumeCommand = defineCommand({
  name: 'volume',
  description: 'Lihat atau ubah volume musik',
  options: [
    {
      name: 'nilai',
      description: 'Volume dalam persen (1–150)',
      type: 'integer',
      minValue: 1,
      maxValue: 150,
    },
  ],
  async execute(ctx) {
    const value = ctx.options.getInteger('nilai');
    if (value === null) {
      const current =
        musicFor(ctx.module).get(ctx.guild.id)?.volume ??
        new MusicRepository(ctx.module.db).volume(ctx.guild.id);
      await say(ctx, `🔊 Volume sekarang **${current}%**.`);
      return;
    }
    await withControl(ctx, async (player) => {
      player.setVolume(value);
      new MusicRepository(ctx.module.db).setVolume(ctx.guild.id, value, Date.now());
      void player.refresh();
      await say(ctx, `🔊 Volume diubah ke **${value}%**.`);
    });
  },
});

const LOOP_CHOICES: Record<string, LoopMode> = { mati: 'off', lagu: 'track', antrean: 'queue' };

export const loopCommand = defineCommand({
  name: 'loop',
  description: 'Ulang lagu ini, ulang seluruh antrean, atau matikan',
  options: [
    {
      name: 'mode',
      description: 'Mode ulang',
      type: 'string',
      required: true,
      choices: [
        { name: 'Mati', value: 'mati' },
        { name: 'Lagu ini', value: 'lagu' },
        { name: 'Seluruh antrean', value: 'antrean' },
      ],
    },
  ],
  execute: (ctx) =>
    withControl(ctx, async (player) => {
      const mode = LOOP_CHOICES[ctx.options.getString('mode', true)] ?? 'off';
      player.setLoop(mode);
      void player.refresh();
      await say(ctx, `🔁 Ulang: **${LOOP_LABEL[mode]}**.`);
    }),
});

export const shuffleCommand = defineCommand({
  name: 'shuffle',
  description: 'Acak urutan antrean',
  execute: (ctx) =>
    withControl(ctx, async (player) => {
      if (player.queue.items.length < 2) {
        await fail(ctx, 'Perlu minimal 2 lagu di antrean untuk diacak.');
        return;
      }
      player.shuffle();
      await say(ctx, `🔀 ${player.queue.items.length} lagu di antrean sudah diacak.`);
    }),
});

export const removeCommand = defineCommand({
  name: 'remove',
  description: 'Hapus lagu dari antrean',
  options: [
    {
      name: 'nomor',
      description: 'Nomor lagu di /queue',
      type: 'integer',
      required: true,
      minValue: 1,
    },
  ],
  execute: (ctx) =>
    withControl(ctx, async (player) => {
      const removed = player.removeAt(ctx.options.getInteger('nomor', true));
      if (!removed) {
        await fail(ctx, `Nomor itu tidak ada. Antrean berisi ${player.queue.items.length} lagu.`);
        return;
      }
      await say(ctx, `🗑️ ${trackLink(removed.track)} dihapus dari antrean.`);
    }),
});

export const controlCommands = [
  skipCommand,
  stopCommand,
  pauseCommand,
  resumeCommand,
  queueCommand,
  nowPlayingCommand,
  volumeCommand,
  loopCommand,
  shuffleCommand,
  removeCommand,
];
