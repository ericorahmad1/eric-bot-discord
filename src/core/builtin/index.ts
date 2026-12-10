import { PermissionFlagsBits } from 'discord.js';
import { defineModule } from '../module/define.js';
import type { ModuleDefinition } from '../module/types.js';
import { createHelp, createMenu, createPing, createSetup, createStatus } from './commands.js';
import type { RuntimeProvider } from './runtime.js';

/**
 * The framework's own module: /ping /help /menu /status /setup. Always on.
 * Built per bot because /setup lists the bot's switchable modules.
 */
export function createCoreModule(
  featureModules: readonly ModuleDefinition[],
  getRuntime: RuntimeProvider,
  options: { allowPrefixToggle: boolean },
): ModuleDefinition {
  const toggleable = featureModules.filter((module) => !module.alwaysEnabled);
  const menu = createMenu(getRuntime);
  return defineModule({
    name: 'core',
    label: 'Umum',
    emoji: '🧭',
    description: 'Bantuan, status bot, dan pengaturan server',
    alwaysEnabled: true,
    permissions: [
      PermissionFlagsBits.ViewChannel,
      PermissionFlagsBits.SendMessages,
      PermissionFlagsBits.EmbedLinks,
      PermissionFlagsBits.ReadMessageHistory,
      PermissionFlagsBits.UseExternalEmojis,
      PermissionFlagsBits.AttachFiles,
    ],
    commands: [
      createPing(),
      createHelp(getRuntime),
      menu.command,
      createStatus(getRuntime),
      createSetup(toggleable, getRuntime, options.allowPrefixToggle),
    ],
    components: [menu.component],
  });
}
