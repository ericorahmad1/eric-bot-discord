import {
  defineCommand,
  errorEmbed,
  infoEmbed,
  selfRef,
  type CommandContext,
  type CommandOption,
} from '#core';
import { ChannelType, PermissionFlagsBits } from 'discord.js';
import { admit, TrackQueue, type Admission } from '../queue.js';
import { musicFor, type MusicService } from '../service.js';
import { parseLookup, type Lookup, type SourceChoice } from '../sources.js';
import { formatDuration } from '../track.js';
import { trackLink } from '../views.js';
import { classifyError, YtDlpError, type Resolved } from '../ytdlp.js';

const fail = (ctx: CommandContext, text: string) =>
  ctx.reply({ embeds: [errorEmbed(text)] }, { ephemeral: true });

const SOURCE_CHOICES: CommandOption['choices'] = [
  { name: 'Otomatis (YouTube, lalu SoundCloud)', value: 'auto' },
  { name: 'YouTube', value: 'youtube' },
  { name: 'YouTube Music', value: 'youtube-music' },
  { name: 'SoundCloud', value: 'soundcloud' },
];

/** Searches each source in turn; a link is read directly. */
async function find(
  music: MusicService,
  lookup: Extract<Lookup, { kind: 'url' | 'search' }>,
  playlistLimit: number,
): Promise<Resolved[] | YtDlpError> {
  if (lookup.kind === 'url') {
    try {
      return await music.ytdlp.lookup(lookup, lookup.playlist ? playlistLimit : 1);
    } catch (error) {
      return error instanceof YtDlpError ? error : classifyError(error);
    }
  }
  let failure: YtDlpError | null = null;
  for (const source of lookup.sources) {
    try {
      const found = await music.ytdlp.lookup(lookup, 1, source);
      if (found.length > 0) return found;
    } catch (error) {
      failure = error instanceof YtDlpError ? error : classifyError(error);
      if (failure.kind === 'missing') break;
    }
  }
  return failure ?? [];
}

function lookupErrorText(error: YtDlpError): string {
  switch (error.kind) {
    case 'missing':
      return 'Musik belum bisa diputar: yt-dlp belum terpasang di server. Kabari admin, ya.';
    case 'blocked':
      return 'YouTube sedang meminta login. Coba cari di SoundCloud dengan awalan `sc`, mis. `/play sc judul lagu`.';
    case 'unavailable':
      return 'Lagu itu tidak tersedia (privat, dihapus, atau dibatasi).';
    case 'failed':
      return 'Gagal mengambil lagu. Coba lagi sebentar lagi.';
  }
}

/** Why some or all tracks were left out. */
function admissionNotes(admission: Admission, maxMinutes: number, maxPerUser: number): string[] {
  const notes: string[] = [];
  if (admission.live > 0) notes.push(`${admission.live} siaran live dilewati (belum didukung).`);
  if (admission.tooLong > 0) {
    notes.push(`${admission.tooLong} lagu dilewati karena lebih dari ${maxMinutes} menit.`);
  }
  if (admission.dropped > 0) {
    notes.push(
      admission.limitedBy === 'user'
        ? `${admission.dropped} lagu tidak masuk: maksimal ${maxPerUser} lagu per orang di antrean.`
        : `${admission.dropped} lagu tidak masuk: antrean sudah penuh.`,
    );
  }
  return notes;
}

export const playCommand = defineCommand({
  name: 'play',
  description: 'Putar lagu dari YouTube, YouTube Music, atau SoundCloud',
  aliases: ['p'],
  cooldownMs: 3_000,
  options: [
    {
      name: 'lagu',
      description: 'Judul atau link. Awalan sc / yt / ytm memilih sumber, mis. "sc lofi"',
      type: 'string',
      required: true,
      maxLength: 300,
    },
    {
      name: 'sumber',
      description: 'Tempat mencari (bawaan: YouTube, lalu SoundCloud)',
      type: 'string',
      slashOnly: true,
      choices: SOURCE_CHOICES,
    },
  ],
  async execute(ctx) {
    const persona = ctx.botConfig.persona;
    const limits = ctx.botConfig.music;
    const channel = ctx.member.voice.channel;
    if (!channel) {
      await fail(ctx, 'Masuk ke voice channel dulu, lalu putar lagunya.');
      return;
    }
    if (channel.type !== ChannelType.GuildVoice) {
      await fail(ctx, 'Musik belum bisa diputar di stage channel.');
      return;
    }
    const music = musicFor(ctx.module);
    const busyElsewhere = () => {
      const botChannel = ctx.guild.members.me?.voice.channelId ?? null;
      return music.get(ctx.guild.id)?.isPlaying && botChannel && botChannel !== channel.id
        ? botChannel
        : null;
    };
    const elsewhere = busyElsewhere();
    if (elsewhere) {
      await fail(
        ctx,
        `${selfRef(persona, true)} sedang memutar musik di <#${elsewhere}>. Masuk ke sana untuk menambah lagu.`,
      );
      return;
    }
    if (ctx.guild.members.me?.voice.channelId !== channel.id) {
      const bot = ctx.guild.members.me;
      const granted = bot ? channel.permissionsFor(bot) : null;
      const needed = [
        PermissionFlagsBits.ViewChannel,
        PermissionFlagsBits.Connect,
        PermissionFlagsBits.Speak,
      ];
      if (!granted?.has(needed)) {
        await fail(
          ctx,
          `${selfRef(persona, true)} tidak punya izin View Channel, Connect, dan Speak di <#${channel.id}>.`,
        );
        return;
      }
      if (!channel.joinable) {
        await fail(ctx, `<#${channel.id}> sedang penuh.`);
        return;
      }
    }

    const lookup = parseLookup(
      ctx.options.getString('lagu', true),
      (ctx.options.getString('sumber') ?? 'auto') as SourceChoice,
    );
    if (lookup.kind === 'invalid') {
      await fail(
        ctx,
        lookup.reason === 'link'
          ? 'Link hanya bisa dari YouTube, YouTube Music, atau SoundCloud.'
          : 'Tulis judul lagu atau link-nya.',
      );
      return;
    }

    await ctx.defer();
    const found = await find(music, lookup, limits.playlistLimit);
    if (found instanceof YtDlpError) {
      ctx.logger.warn({ kind: found.kind, err: found.message }, 'music lookup failed');
      await fail(ctx, lookupErrorText(found));
      return;
    }
    if (found.length === 0) {
      await fail(
        ctx,
        lookup.kind === 'search'
          ? `Tidak ada hasil untuk **${lookup.query.slice(0, 100)}**.`
          : 'Tidak ada lagu di link itu.',
      );
      return;
    }

    const preview = admit(
      music.get(ctx.guild.id)?.queue ?? new TrackQueue(),
      ctx.user.id,
      found,
      music.limits,
    );
    const notes = (admission: Admission) =>
      admissionNotes(admission, limits.maxTrackMinutes, limits.maxPerUser);
    if (preview.accepted.length === 0) {
      await fail(ctx, notes(preview).join('\n') || 'Tidak ada lagu yang bisa ditambahkan.');
      return;
    }
    const stillElsewhere = busyElsewhere();
    if (stillElsewhere) {
      await fail(ctx, `Musik baru saja diputar di <#${stillElsewhere}>. Masuk ke sana dulu.`);
      return;
    }

    let player;
    try {
      player = await music.ensure(ctx.guild, channel.id, ctx.channel?.id ?? null);
    } catch (error) {
      ctx.logger.warn({ err: error, channelId: channel.id }, 'music join failed');
      await fail(
        ctx,
        `${selfRef(persona, true)} gagal tersambung ke <#${channel.id}>. Coba lagi sebentar lagi.`,
      );
      return;
    }
    const admission = admit(player.queue, ctx.user.id, found, music.limits);
    if (admission.accepted.length === 0) {
      await fail(ctx, notes(admission).join('\n') || 'Tidak ada lagu yang bisa ditambahkan.');
      return;
    }
    const startsNow = player.enqueue(admission.accepted);

    const first = admission.accepted[0];
    const lines: string[] = [];
    if (lookup.kind === 'url' && lookup.playlist) {
      lines.push(`📃 **${admission.accepted.length} lagu** dari playlist masuk antrean.`);
    } else if (first) {
      const duration = `\`${formatDuration(first.track.durationMs)}\``;
      lines.push(
        startsNow
          ? `▶️ Memutar ${trackLink(first.track)} ${duration}`
          : `➕ ${trackLink(first.track)} ${duration} masuk antrean di posisi **#${player.queue.items.length}**.`,
      );
    }
    lines.push(...notes(admission));
    await ctx.reply({ embeds: [infoEmbed(ctx.botConfig, undefined, lines.join('\n'))] });
  },
});
