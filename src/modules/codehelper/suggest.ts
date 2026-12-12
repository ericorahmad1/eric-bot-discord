import { addressFor, type ModuleContext } from '#core';
import { ChannelType, PermissionFlagsBits, type GuildBasedChannel, type Message } from 'discord.js';
import { longestCodeBlock, SuggestCooldown, SUGGESTION_TTL_MS } from './service.js';
import type { CodeHelperSettings } from './settings.js';
import { suggestionMessage } from './views.js';

/** What the bot needs in a channel to suggest and make threads. */
export const CHANNEL_PERMISSIONS = [
  PermissionFlagsBits.ViewChannel,
  PermissionFlagsBits.SendMessages,
  PermissionFlagsBits.EmbedLinks,
  PermissionFlagsBits.CreatePublicThreads,
  PermissionFlagsBits.SendMessagesInThreads,
];

export function missingPermissions(channel: GuildBasedChannel): bigint[] {
  const me = channel.guild.members.me;
  const granted = me ? channel.permissionsFor(me) : null;
  return CHANNEL_PERMISSIONS.filter((p) => !granted?.has(p));
}

const cooldowns = new WeakMap<ModuleContext, SuggestCooldown>();
const cooldownOf = (ctx: ModuleContext) => {
  let cooldown = cooldowns.get(ctx);
  if (!cooldown) cooldowns.set(ctx, (cooldown = new SuggestCooldown()));
  return cooldown;
};

const timers = new Set<NodeJS.Timeout>();

/** Removes unanswered suggestions; called on shutdown. */
export function clearTimers(): void {
  for (const timer of timers) clearTimeout(timer);
  timers.clear();
}

/** Commands and messages to the bot are left alone, even with long code in them. */
function isForBot(ctx: ModuleContext, message: Message<true>): boolean {
  const prefix = ctx.guilds.get(message.guildId)?.prefix;
  const botId = message.client.user.id;
  const content = message.content.trimStart();
  return (
    (prefix !== undefined && content.startsWith(prefix)) ||
    content.startsWith(`<@${botId}>`) ||
    content.startsWith(`<@!${botId}>`)
  );
}

/** A long code block in a watched text channel gets a "move to a thread" suggestion. */
export async function suggest(ctx: ModuleContext, message: Message): Promise<void> {
  if (!message.inGuild() || message.author.bot || message.webhookId) return;
  const channel = message.channel;
  if (channel.type !== ChannelType.GuildText) return;
  const settings = ctx.settings<CodeHelperSettings>(message.guildId);
  if (settings.channelIds.length > 0 && !settings.channelIds.includes(channel.id)) return;
  const block = longestCodeBlock(message.content);
  if (!block || block.lines < settings.minLines || isForBot(ctx, message)) return;
  if (missingPermissions(channel).length > 0) return;
  if (!cooldownOf(ctx).take(channel.id, message.author.id)) return;

  const addressAs = addressFor(
    { id: message.author.id, displayName: message.member?.displayName ?? message.author.username },
    ctx.env.OWNER_IDS,
    ctx.botConfig.persona,
  );
  const reply = await message.reply(
    suggestionMessage(ctx.botConfig, addressAs, block.lines, message.id, message.author.id),
  );
  const timer = setTimeout(() => {
    timers.delete(timer);
    reply.delete().catch(() => undefined);
  }, SUGGESTION_TTL_MS);
  timer.unref();
  timers.add(timer);
}
