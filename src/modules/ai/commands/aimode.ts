import {
  defineCommand,
  errorEmbed,
  infoEmbed,
  successEmbed,
  type AiMode,
  type CommandContext,
} from '#core';
import { aiFor } from '../service.js';
import { MODE_INFO } from '../views.js';

const MODES: readonly AiMode[] = ['off', 'stateless', 'short', 'persistent'];

const isMode = (value: string): value is AiMode => (MODES as readonly string[]).includes(value);

function allowedList(ctx: CommandContext): string {
  return ctx.botConfig.ai.allowedModes
    .map((mode) => `• \`${mode}\`: ${MODE_INFO[mode]}`)
    .join('\n');
}

/**
 * Chooses the guild's AI memory mode among `BotConfig.ai.allowedModes`
 * (SPEC §4). Changing it deletes the memory stored so far, so nothing kept
 * under the old mode outlives the change.
 */
export const aimodeCommand = defineCommand({
  name: 'aimode',
  description: 'Lihat atau atur mode ingatan AI di server ini',
  aliases: ['modeai'],
  access: 'admin',
  options: [
    {
      name: 'mode',
      description: 'Mode baru (kosongkan untuk melihat mode sekarang)',
      type: 'string',
      choices: [
        { name: 'off: AI mati', value: 'off' },
        { name: 'stateless: tanpa ingatan', value: 'stateless' },
        { name: 'short: ingatan singkat (24 jam)', value: 'short' },
        { name: 'persistent: ingatan panjang', value: 'persistent' },
      ],
    },
  ],
  async execute(ctx) {
    const ai = aiFor(ctx.module);
    const current = ai.mode(ctx.guildConfig);
    const wanted = ctx.options.getString('mode');

    if (wanted === null) {
      await ctx.reply(
        {
          embeds: [
            infoEmbed(
              ctx.botConfig,
              'Mode AI',
              `Mode AI di server ini: \`${current}\` (${MODE_INFO[current]}).\n\n` +
                `Pilihan di ${ctx.botConfig.displayName}:\n${allowedList(ctx)}`,
            ),
          ],
        },
        { ephemeral: true },
      );
      return;
    }

    if (!isMode(wanted) || !ctx.botConfig.ai.allowedModes.includes(wanted)) {
      await ctx.reply(
        {
          embeds: [
            errorEmbed(
              `Mode \`${wanted}\` tidak tersedia di ${ctx.botConfig.displayName}.\n\n` +
                `Pilihan:\n${allowedList(ctx)}`,
            ),
          ],
        },
        { ephemeral: true },
      );
      return;
    }

    if (wanted === current) {
      await ctx.reply(
        {
          embeds: [
            infoEmbed(
              ctx.botConfig,
              'Mode AI',
              `Mode AI sudah \`${current}\` (${MODE_INFO[current]}).`,
            ),
          ],
        },
        { ephemeral: true },
      );
      return;
    }

    ctx.module.guilds.update(ctx.guild.id, { aiMode: wanted });
    const removed = ai.repo.forgetGuild(ctx.guild.id);
    ctx.logger.info(
      { guildId: ctx.guild.id, from: current, to: wanted, removed },
      'AI mode changed',
    );
    await ctx.reply(
      {
        embeds: [
          successEmbed(
            `Mode AI sekarang \`${wanted}\` (${MODE_INFO[wanted]}).` +
              (removed > 0 ? '\nIngatan AI yang tersimpan di server ini sudah dihapus.' : ''),
          ),
        ],
      },
      { ephemeral: true },
    );
  },
});
