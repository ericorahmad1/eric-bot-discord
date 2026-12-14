import { defineComponent, errorEmbed, infoEmbed, type ComponentContext } from '#core';
import { MessageFlags } from 'discord.js';
import { checkControl, requestSkipStop } from './control.js';
import type { GuildPlayer } from './player.js';
import { BUTTON, nowPlayingEmbed, playerButtons, skipStopText } from './views.js';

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

/** ⏭️ and ⏹️ follow /skip and /stop: act at once, or add a vote (SPEC §10). */
const skipOrStop = (action: 'skip' | 'stop') => (context: ComponentContext) =>
  withControl(context, async (player) => {
    const { interaction, module } = context;
    const outcome = requestSkipStop(
      module,
      player,
      { member: interaction.member, guildConfig: context.guildConfig, canUse: context.canUse },
      action,
    );
    const answer = skipStopText(action, outcome, interaction.member.displayName);
    await interaction.reply({
      embeds: [infoEmbed(module.botConfig, undefined, answer.text)],
      allowedMentions: { parse: [] },
      ...(answer.private ? { flags: MessageFlags.Ephemeral } : {}),
    });
  });

export const skipButton = defineComponent({ id: BUTTON.skip, handle: skipOrStop('skip') });

export const stopButton = defineComponent({ id: BUTTON.stop, handle: skipOrStop('stop') });

export const loopButton = defineComponent({
  id: BUTTON.loop,
  handle: (context) =>
    withControl(context, async (player) => {
      player.cycleLoop();
      await redraw(context, player);
    }),
});

export const components = [pauseButton, skipButton, stopButton, loopButton];
