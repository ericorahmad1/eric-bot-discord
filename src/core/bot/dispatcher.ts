import type { Client, ClientEvents } from 'discord.js';
import type { Logger } from '../utils/logger.js';
import { extractGuildId } from './guild-filter.js';

type Handler<K extends keyof ClientEvents> = (...args: ClientEvents[K]) => unknown;

interface Registration {
  owner: string;
  handler: (...args: unknown[]) => unknown;
  /** Extra per-guild gate, e.g. "is this module enabled here". */
  gate?: (guildId: string) => boolean;
  /** 'other' = only for guilds the *other* process (dev/prod) serves. */
  scope: 'own' | 'other';
}

/**
 * The only place that calls `client.on` (SPEC §3, §17.4). Every handler gets
 * the dev/prod guild filter, an optional per-guild gate and its own error
 * boundary, so one failing module never breaks another.
 */
export class Dispatcher {
  private readonly handlers = new Map<keyof ClientEvents, Registration[]>();
  private attached = false;

  constructor(
    private readonly client: Client,
    private readonly handlesGuild: (guildId: string | null) => boolean,
    private readonly logger: Logger,
  ) {}

  on<K extends keyof ClientEvents>(
    event: K,
    owner: string,
    handler: Handler<K>,
    gate?: (guildId: string) => boolean,
  ): void {
    if (this.attached) throw new Error('Register handlers before calling attach()');
    const list = this.handlers.get(event) ?? [];
    list.push({
      owner,
      handler: handler as (...args: unknown[]) => unknown,
      scope: 'own',
      ...(gate ? { gate } : {}),
    });
    this.handlers.set(event, list);
  }

  /**
   * Framework only: a handler for events in guilds the other process serves
   * (prod for the dev guild, dev for the rest). Used to answer when that
   * process is down.
   */
  onOtherGuilds<K extends keyof ClientEvents>(event: K, owner: string, handler: Handler<K>): void {
    if (this.attached) throw new Error('Register handlers before calling attach()');
    const list = this.handlers.get(event) ?? [];
    list.push({ owner, handler: handler as (...args: unknown[]) => unknown, scope: 'other' });
    this.handlers.set(event, list);
  }

  attach(): void {
    if (this.attached) return;
    this.attached = true;
    for (const [event, registrations] of this.handlers) {
      this.client.on(event, (...args: unknown[]) => {
        const guildId = extractGuildId(args);
        const own = this.handlesGuild(guildId);
        for (const registration of registrations) {
          if (registration.scope === 'other') {
            if (own || guildId === null) continue;
          } else if (!own) {
            continue;
          }
          if (guildId !== null && registration.gate && !registration.gate(guildId)) continue;
          Promise.resolve()
            .then(() => registration.handler(...args))
            .catch((error: unknown) =>
              this.logger.error(
                { err: error, event, module: registration.owner, guildId },
                'event handler failed',
              ),
            );
        }
      });
    }
  }
}
