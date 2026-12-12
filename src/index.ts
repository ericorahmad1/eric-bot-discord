import { runBot } from '#core';
import { botConfig } from './bot.config.js';
import ai from './modules/ai/index.js';
import audit from './modules/audit/index.js';
import codehelper from './modules/codehelper/index.js';
import management from './modules/management/index.js';
import moderation from './modules/moderation/index.js';
import music from './modules/music/index.js';
import reactionroles from './modules/reactionroles/index.js';
import reminders from './modules/reminders/index.js';
import tempvoice from './modules/tempvoice/index.js';
import tickets from './modules/tickets/index.js';
import voicetracker from './modules/voicetracker/index.js';
import webhooks from './modules/webhooks/index.js';
import welcome from './modules/welcome/index.js';

/**
 * The only place where modules are assembled. Add a feature by importing its
 * module and adding it to this list; remove it by deleting the line.
 */
await runBot({
  config: botConfig,
  modules: [
    moderation,
    management,
    audit,
    welcome,
    reactionroles,
    music,
    ai,
    reminders,
    voicetracker,
    tempvoice,
    tickets,
    codehelper,
    webhooks,
  ],
});
