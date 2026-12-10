import type { __Module__Repository } from './repository.js';

/** Business logic. Keep discord.js out of here so it is easy to test. */
export class __Module__Service {
  constructor(
    private readonly repository: __Module__Repository,
    private readonly now: () => number = Date.now,
  ) {}

  greet(
    guildId: string,
    userId: string,
    greeting: string,
    name: string,
  ): { text: string; count: number } {
    this.repository.addEntry(guildId, userId, this.now());
    const count = this.repository.countEntries(guildId, userId);
    return { text: `${greeting}, ${name}!`, count };
  }
}
