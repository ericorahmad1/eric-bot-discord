import { defineEvent, type ModuleContext } from '#core';
import { rememberBan, settle, wasBanned } from './bans.js';
import type { WelcomeSettings } from './settings.js';
import { giveAutoRole, messageFor, postToChannel, sendDm } from './service.js';

/** Runs independent steps so one failure (e.g. a missing permission) does not stop the others. */
async function each(
  ctx: ModuleContext,
  guildId: string,
  steps: Record<string, () => Promise<void>>,
): Promise<void> {
  const names = Object.keys(steps);
  const results = await Promise.allSettled(names.map((name) => steps[name]!()));
  results.forEach((result, index) => {
    if (result.status === 'rejected') {
      ctx.logger.warn({ err: result.reason, guildId, step: names[index] }, 'welcome step failed');
    }
  });
}

const memberJoined = defineEvent('guildMemberAdd', async (ctx, member) => {
  const guildId = member.guild.id;
  if (member.user.bot) return;
  const settings = ctx.settings<WelcomeSettings>(guildId);
  await each(ctx, guildId, {
    autoRole: () => giveAutoRole(ctx, member),
    welcome: () => postToChannel(ctx, member.guild, messageFor(ctx, 'welcome', member)),
    dm: () => (settings.dmEnabled ? sendDm(ctx, member) : Promise.resolve()),
  });
});

/** No goodbye for banned members (owner's choice); kicks and normal leaves still get one. */
const memberLeft = defineEvent('guildMemberRemove', async (ctx, member) => {
  const guildId = member.guild.id;
  if (member.user.bot) return;
  if (!ctx.settings<WelcomeSettings>(guildId).goodbyeEnabled) return;
  if (!ctx.guilds.get(guildId)?.welcomeChannelId) return;
  await settle();
  if (await wasBanned(ctx, member.guild, member.id)) return;
  await postToChannel(ctx, member.guild, messageFor(ctx, 'goodbye', member));
});

const memberBanned = defineEvent('guildBanAdd', (ctx, ban) => {
  rememberBan(ctx, ban.guild.id, ban.user.id);
});

/** Members who join a server with membership screening get the auto-role once they accept the rules. */
const memberAccepted = defineEvent('guildMemberUpdate', async (ctx, before, after) => {
  if (before.partial || !before.pending || after.pending) return;
  await giveAutoRole(ctx, after);
});

export const events = [memberJoined, memberLeft, memberBanned, memberAccepted];
