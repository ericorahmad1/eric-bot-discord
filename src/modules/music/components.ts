import { defineComponent, errorEmbed, infoEmbed, type ComponentContext } from '#core';
import { escapeMarkdown, MessageFlags } from 'discord.js';
import { checkControl } from './control.js';
import type { GuildPlayer } from './player.js';
import { BUTTON, nowPlayingEmbed, playerButtons, trackLink } from './views.js';

/** Player buttons follow the same rule as the commands: be in the bot's voice channel. */
async function withControl(
  { interaction, module }: ComponentContext,
  act: (player: GuildPlayer) => Promise<void>,
): Promise<void> {
  const check = checkControl(module, interaction.guild, interaction.member);
  if (!check.ok) {
    await interaction.reply({ embeds: [errorEmbed(check.text)], flags: MessageFlags.Ephemeral });
    return;
  }
  await act(check.player);
}

/** Redraws the message the button sits on. */
async function redraw(context: ComponentContext, player: GuildPlayer): Promise<void> {
  const view = player.view();
  await context.interaction.update({
    embeds: [nowPlayingEmbed(context.module.botConfig, view, false)],
    components: [playerButtons(view)],
  });
}

const who = (context: ComponentContext) => escapeMarkdown(context.interaction.member.displayName);

export const pauseButton = defineComponent({
  id: BUTTON.pause,
  handle: (context) =>
    withControl(context, async (player) => {
      if (player.paused) player.resume();
      else if (!player.pause()) {
        await context.interaction.reply({
          embeds: [errorEmbed('Lagu masih dimuat, coba sebentar lagi.')],
          flags: MessageFlags.Ephemeral,
        });
        return;
      }
      await redraw(context, player);
    }),
});

export const skipButton = defineComponent({
  id: BUTTON.skip,
  handle: (context) =>
    withControl(context, async (player) => {
      const current = player.queue.current;
      player.skip();
      await context.interaction.reply({
        embeds: [
          infoEmbed(
            context.module.botConfig,
            undefined,
            `⏭️ **${who(context)}** melewati ${current ? trackLink(current.track) : 'lagu'}.`,
          ),
        ],
        allowedMentions: { parse: [] },
      });
    }),
});

export const stopButton = defineComponent({
  id: BUTTON.stop,
  handle: (context) =>
    withControl(context, async (player) => {
      player.stop();
      await context.interaction.reply({
        embeds: [
          infoEmbed(
            context.module.botConfig,
            undefined,
            `⏹️ **${who(context)}** menghentikan musik dan mengosongkan antrean.`,
          ),
        ],
        allowedMentions: { parse: [] },
      });
    }),
});

export const loopButton = defineComponent({
  id: BUTTON.loop,
  handle: (context) =>
    withControl(context, async (player) => {
      player.cycleLoop();
      await redraw(context, player);
    }),
});

export const components = [pauseButton, skipButton, stopButton, loopButton];
