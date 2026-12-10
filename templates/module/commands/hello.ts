import { defineCommand, type CommandContext } from '#core';
import { __Module__Repository } from '../repository.js';
import { __Module__Service } from '../service.js';
import type { __Module__Settings } from '../settings.js';
import { greetingEmbed } from '../views.js';

/** Thin: read options → call the service → render. */
export const helloCommand = defineCommand({
  name: '__module__',
  description: 'Contoh perintah dari modul __module__',
  options: [{ name: 'nama', description: 'Siapa yang disapa', type: 'string', maxLength: 50 }],
  async execute(ctx: CommandContext) {
    const settings = ctx.module.settings<__Module__Settings>(ctx.guild.id);
    const service = new __Module__Service(new __Module__Repository(ctx.module.db));
    const name = ctx.options.getString('nama') ?? ctx.user.username;
    const result = service.greet(ctx.guild.id, ctx.user.id, settings.greeting, name);
    await ctx.reply({ embeds: [greetingEmbed(ctx.botConfig, result.text, result.count)] });
  },
});
