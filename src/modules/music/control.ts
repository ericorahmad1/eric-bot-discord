import { selfRef, type AccessLevel, type GuildConfig, type ModuleContext } from '#core';
import type { Guild, GuildMember } from 'discord.js';
import type { GuildPlayer } from './player.js';
import { musicFor } from './service.js';
import type { QueueItem } from './track.js';
import { needsVote, type VoteAction } from './vote.js';

export type ControlCheck = { ok: true; player: GuildPlayer } | { ok: false; text: string };

/**
 * Who may steer the music: anyone in the bot's voice channel. /skip and /stop
 * may also need a vote, see `requestSkipStop`. Commands and player buttons
 * share these checks.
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

export interface SkipStopCaller {
  member: GuildMember;
  guildConfig: GuildConfig;
  canUse: (level: AccessLevel) => boolean;
}

export type SkipStopOutcome =
  /** Done: the track was skipped or the music stopped. `vote` is set when a vote passed. */
  | { kind: 'done'; current: QueueItem | null; vote: { count: number; needed: number } | null }
  /** Only a vote was added (`already`: the caller had voted before). */
  | { kind: 'vote'; current: QueueItem | null; already: boolean; count: number; needed: number };

/**
 * /skip and /stop, by command or button, for a caller who passed
 * `checkControl`. Follows `BotConfig.music.skipRule` (SPEC §10).
 */
export function requestSkipStop(
  module: ModuleContext,
  player: GuildPlayer,
  caller: SkipStopCaller,
  action: VoteAction,
): SkipStopOutcome {
  const current = player.queue.current;
  const act = (vote: { count: number; needed: number } | null): SkipStopOutcome => {
    if (action === 'skip') player.skip();
    else player.stop();
    return { kind: 'done', current, vote };
  };

  const rule = module.botConfig.music.skipRule;
  if (rule === 'open' || !current) return act(null);

  const listenerIds = [...(caller.member.voice.channel?.members.values() ?? [])]
    .filter((listener) => !listener.user.bot)
    .map((listener) => listener.id);
  const voteNeeded = needsVote({
    rule,
    memberId: caller.member.id,
    isMod: caller.canUse('mod'),
    memberRoleIds: new Set(caller.member.roles.cache.keys()),
    djRoleId: caller.guildConfig.djRoleId,
    requesterId: current.requesterId,
    listenerIds,
  });
  if (!voteNeeded) return act(null);

  const result = player.votes.add(action, current, caller.member.id, listenerIds);
  if (result.status === 'passed') return act({ count: result.count, needed: result.needed });
  return {
    kind: 'vote',
    current,
    already: result.status === 'already',
    count: result.count,
    needed: result.needed,
  };
}
