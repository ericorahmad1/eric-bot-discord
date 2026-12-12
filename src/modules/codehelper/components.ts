import { defineComponent, errorEmbed, successEmbed, type ComponentContext } from '#core';
import { MessageFlags, ThreadAutoArchiveDuration, type EmbedBuilder } from 'discord.js';
import { longestCodeBlock, threadTitle } from './service.js';
import { DISMISS, THREAD } from './views.js';

const reply = (ctx: ComponentContext, embed: EmbedBuilder) =>
  ctx.interaction.reply({ embeds: [embed], flags: MessageFlags.Ephemeral });

/** The suggestion belongs to the code's author; mods may act on it too. */
async function allowed(ctx: ComponentContext, authorId: string): Promise<boolean> {
  if (ctx.interaction.user.id === authorId || ctx.canUse('mod')) return true;
  await reply(ctx, errorEmbed('Tombol ini untuk penulis kodenya.'));
  return false;
}

const removeSuggestion = (ctx: ComponentContext) =>
  ctx.interaction.message.delete().catch(() => undefined);

/** Starts a public thread on the code message and points everyone to it. */
export const threadButton = defineComponent({
  id: THREAD,
  async handle(ctx) {
    const [messageId = '', authorId = ''] = ctx.data;
    if (!(await allowed(ctx, authorId))) return;
    const channel = ctx.interaction.channel;
    const message = await channel?.messages.fetch(messageId).catch(() => null);
    if (!message) {
      await reply(ctx, errorEmbed('Pesan kodenya sudah dihapus.'));
      await removeSuggestion(ctx);
      return;
    }
    if (message.thread) {
      await reply(ctx, successEmbed(`Kode ini sudah punya thread: <#${message.thread.id}>`));
      await removeSuggestion(ctx);
      return;
    }
    const author = message.member?.displayName ?? message.author.username;
    const thread = await message.startThread({
      name: threadTitle(message.content, longestCodeBlock(message.content), author),
      autoArchiveDuration: ThreadAutoArchiveDuration.OneDay,
      reason: `Blok kode panjang dari ${message.author.username}`,
    });
    // A designed ping: brings the author into the thread when a mod made it.
    await thread.send({
      content: `<@${authorId}> pembahasan kode ini dilanjutkan di sini.`,
      allowedMentions: { parse: [], users: [authorId] },
    });
    await reply(ctx, successEmbed(`Thread dibuat: <#${thread.id}>`));
    await removeSuggestion(ctx);
  },
});

export const dismissButton = defineComponent({
  id: DISMISS,
  async handle(ctx) {
    const [authorId = ''] = ctx.data;
    if (!(await allowed(ctx, authorId))) return;
    await ctx.interaction.deferUpdate();
    await removeSuggestion(ctx);
  },
});

export const components = [threadButton, dismissButton];
