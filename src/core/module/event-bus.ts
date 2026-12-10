import type { Logger } from '../utils/logger.js';

/**
 * Typed events modules use to talk to each other without importing each
 * other. The framework declares its own events here; a module adds its own
 * with declaration merging in its `events.ts`:
 *
 *   declare module '#core' {
 *     interface BusEvents { 'moderation.warned': { guildId: string; userId: string } }
 *   }
 */
export interface BusEvents {
  'command.denied': {
    guildId: string;
    userId: string;
    command: string;
    reason: 'access' | 'module-disabled' | 'bot-permissions';
    detail?: string;
  };
  'command.failed': { guildId: string; userId: string; command: string; errorId: string };
  'modules.changed': { guildId: string; module: string; enabled: boolean };
}

type Listener<K extends keyof BusEvents> = (payload: BusEvents[K]) => void | Promise<void>;

export class EventBus {
  private readonly listeners = new Map<keyof BusEvents, Set<Listener<never>>>();

  constructor(private readonly logger: Logger) {}

  /** Subscribe; returns a function that unsubscribes. */
  on<K extends keyof BusEvents>(event: K, listener: Listener<K>): () => void {
    let set = this.listeners.get(event);
    if (!set) {
      set = new Set();
      this.listeners.set(event, set);
    }
    set.add(listener);
    return () => set.delete(listener);
  }

  /** Fire and forget. A failing listener is logged and never affects the emitter. */
  emit<K extends keyof BusEvents>(event: K, payload: BusEvents[K]): void {
    const set = this.listeners.get(event);
    if (!set) return;
    for (const listener of set) {
      Promise.resolve()
        .then(() => (listener as Listener<K>)(payload))
        .catch((error: unknown) =>
          this.logger.error({ err: error, event }, 'event bus listener failed'),
        );
    }
  }
}
