import { defineBotConfig } from '#core';

/**
 * Eric Bot: personal bot for one private server (SPEC §4). Everything that
 * makes it behave differently from Kazawa Bot belongs in this file.
 */
export const botConfig = defineBotConfig({
  id: 'eric-bot',
  displayName: 'Eric Bot',
  embedColor: 0x3ba55d,
  // Only BaseCamp Erico (+ the test server) may keep this bot.
  autoLeaveUnlistedGuilds: true,
  // Prefix commands are always on for friends.
  prefix: { default: '!', allowToggle: false },
  // Management is for the owner and the configured admin role only (SPEC D5).
  access: { trustDiscordPermissions: false },
  // The owner is addressed as "Tuan". To rename the bot later, change displayName
  // (and the name/avatar in the Developer Portal); id stays so data is kept.
  // Friends' server: keep message text of deletes/edits, for 180 days (SPEC §4).
  audit: { retentionDays: 180, storeMessageContent: true },
  // Music limits confirmed by the owner (SPEC §4). /skip and /stop stay open to
  // every listener (no DJ role / vote-skip; that is Kazawa Bot's `dj-vote`).
  music: {
    maxQueue: 100,
    maxPerUser: 20,
    maxTrackMinutes: 180,
    playlistLimit: 50,
    skipRule: 'open',
  },
  // AI memory per channel, kept 90 days (SPEC §4). Only Eric Bot may use persistent.
  ai: {
    allowedModes: ['persistent'],
    defaultMode: 'persistent',
    cooldownMs: { persistent: 5_000 },
    dailyUserLimit: 100,
    dailyGuildLimit: null,
    summaryAccess: 'everyone',
    summaryMaxMessages: 100,
  },
  persona: {
    ownerTitle: 'Tuan',
    // The bot calls itself "Hamba" ("Ada yang bisa Hamba bantu?").
    selfReference: 'Hamba',
    maintenanceMessage:
      '🛠️ Saat ini Tuanku sedang melakukan maintenance dan improvement terhadap sistem Hamba. Mohon bersabar, ya.',
  },
});
