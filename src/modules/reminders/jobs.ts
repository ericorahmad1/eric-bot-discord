import { defineJob, type ModuleContext } from '#core';
import type { Reminder } from './repository.js';
import { RemindersRepository } from './repository.js';
import { RemindersService } from './service.js';
import { deliveryText } from './views.js';

/** Reminders sent per guild per run, so one busy guild cannot stall the job. */
const BATCH = 20;

/** Sends to the reminder's channel, or by DM when the channel cannot be used. */
async function send(ctx: ModuleContext, service: RemindersService, reminder: Reminder) {
  const late = service.lateBy(reminder);
  const allowedMentions = { users: [reminder.userId] };
  const channel = await ctx.client.channels.fetch(reminder.channelId).catch(() => null);
  if (channel?.isSendable()) {
    try {
      await channel.send({
        content: deliveryText(ctx.botConfig, reminder, late, false),
        allowedMentions,
      });
      return;
    } catch (error) {
      ctx.logger.warn(
        { err: error, reminderId: reminder.id },
        'reminder channel failed, trying DM',
      );
    }
  }
  try {
    const user = await ctx.client.users.fetch(reminder.userId);
    await user.send({
      content: deliveryText(ctx.botConfig, reminder, late, true),
      allowedMentions,
    });
  } catch (error) {
    ctx.logger.warn({ err: error, reminderId: reminder.id }, 'reminder could not be delivered');
  }
}

let running = false;

/** Sends due reminders. Each one is tried once: channel first, then DM. */
export async function deliverDue(ctx: ModuleContext, now: () => number = Date.now) {
  if (running) return;
  running = true;
  try {
    const repo = new RemindersRepository(ctx.db);
    const service = new RemindersService(repo, now);
    for (const guildId of repo.dueGuilds(now())) {
      if (!ctx.handlesGuild(guildId) || !ctx.isEnabled(guildId)) continue;
      for (const reminder of repo.due(guildId, now(), BATCH)) {
        // Marked first: a crash mid-send must not ping the member twice.
        repo.markDelivered(reminder.id, now());
        await send(ctx, service, reminder);
      }
    }
    const removed = service.cleanup();
    if (removed > 0) ctx.logger.info({ removed }, 'old delivered reminders removed');
  } finally {
    running = false;
  }
}

export const deliverJob = defineJob({
  name: 'reminders-deliver',
  intervalMs: 30_000,
  runOnStart: true,
  run: (ctx) => deliverDue(ctx),
});

export const jobs = [deliverJob];
