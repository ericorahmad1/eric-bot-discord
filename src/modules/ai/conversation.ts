import type { ConversationInput, ModuleContext } from '#core';
import { aiFor, llmErrorText } from './service.js';
import { answerChunks, readableMentions } from './views.js';

/** Bot messages with embeds or buttons (music panel, warnings) are not conversations. */
function isPlainText(message: ConversationInput['repliedTo']): boolean {
  return !!message && message.embeds.length === 0 && message.components.length === 0;
}

/**
 * "@Bot <question>" and replies to the bot's plain answers go to the AI.
 * Returns false (so the bot greets instead) when AI is off for the guild.
 */
export async function converse(ctx: ModuleContext, input: ConversationInput): Promise<boolean> {
  const { message } = input;
  if (input.repliedTo && !isPlainText(input.repliedTo)) return false;
  const ai = aiFor(ctx);
  const mode = ai.mode(input.guildConfig);
  if (mode === 'off') return false;

  const asker = {
    guildId: message.guildId,
    channelId: message.channelId,
    userId: message.author.id,
    name: input.addressAs,
    guildName: message.guild.name,
    channelName: 'name' in message.channel ? message.channel.name : 'channel',
  };
  const send = (text: string) =>
    message.reply({ content: text, allowedMentions: { parse: [], repliedUser: false } });

  const denial = ai.admit(asker, mode);
  if (denial) {
    await send(denial);
    return true;
  }
  if ('sendTyping' in message.channel) await message.channel.sendTyping().catch(() => undefined);
  try {
    const answer = await ai.ask(
      {
        ...asker,
        question: readableMentions(input.text, message.guild),
        repliedTo: input.repliedTo?.content ?? null,
      },
      mode,
    );
    for (const chunk of answerChunks(answer)) await send(chunk);
  } catch (error) {
    ai.forgive(asker.guildId, asker.userId);
    ctx.logger.warn({ err: error, guildId: asker.guildId }, 'AI answer failed');
    await send(llmErrorText(error, ctx));
  }
  return true;
}
