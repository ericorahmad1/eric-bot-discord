import { defineEvent, type ModuleContext } from '#core';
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

const memberLeft = defineEvent('guildMemberRemove', async (ctx, member) => {
  if (member.user.bot) return;
  if (!ctx.settings<WelcomeSettings>(member.guild.id).goodbyeEnabled) return;
  await postToChannel(ctx, member.guild, messageFor(ctx, 'goodbye', member));
});

/** Members who join a server with membership screening get the auto-role once they accept the rules. */
const memberAccepted = defineEvent('guildMemberUpdate', async (ctx, before, after) => {
  if (before.partial || !before.pending || after.pending) return;
  await giveAutoRole(ctx, after);
});

export const events = [memberJoined, memberLeft, memberAccepted];
