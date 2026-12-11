import { selfRef, type ModuleContext } from '#core';
import type { Guild, GuildMember } from 'discord.js';
import type { GuildPlayer } from './player.js';
import { musicFor } from './service.js';

export type ControlCheck = { ok: true; player: GuildPlayer } | { ok: false; text: string };

/**
 * Who may steer the music: anyone in the bot's voice channel (Eric Bot, until
 * DJ/vote-skip in E3c). Commands and player buttons share this check.
 */
export function checkControl(
  module: ModuleContext,
  guild: Guild,
  member: GuildMember,
): ControlCheck {
  const player = musicFor(module).get(guild.id);
  if (!player?.isPlaying) return { ok: false, text: 'Tidak ada musik yang sedang diputar.' };
  const botChannel = guild.members.me?.voice.channelId;
  if (!botChannel) return { ok: false, text: 'Tidak ada musik yang sedang diputar.' };
  if (member.voice.channelId !== botChannel) {
    return {
      ok: false,
      text: `Masuk ke <#${botChannel}> dulu, di sana ${selfRef(module.botConfig.persona)} sedang memutar musik.`,
    };
  }
  return { ok: true, player };
}
