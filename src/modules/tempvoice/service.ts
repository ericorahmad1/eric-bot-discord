import { NAME_MAX } from './settings.js';
import type { TempChannel } from './repository.js';

/** A member gets at most one new channel per this window (hub hopping). */
export const CREATE_COOLDOWN_MS = 10_000;
/** The sweep leaves channels this young alone: their owner may still be moving in. */
export const SWEEP_GRACE_MS = 30_000;

/** Channel name from the template; `{nama}` is the owner's display name. */
export function renderName(template: string, displayName: string): string {
  const name = template.replaceAll('{nama}', displayName).trim().slice(0, NAME_MAX);
  return name.length > 0 ? name : displayName.slice(0, NAME_MAX) || 'Voice';
}

/** The owner, and mods and up, may change a temp channel. */
export const canManage = (channel: TempChannel, userId: string, isMod: boolean): boolean =>
  isMod || channel.ownerId === userId;

/** Someone in the channel may take it over once the owner has left it. */
export const canClaim = (channel: TempChannel, userId: string, ownerPresent: boolean): boolean =>
  channel.ownerId !== userId && !ownerPresent;

/** Lets one creation run per member at a time, and not again within the cooldown. */
export class CreateGuard {
  private readonly busy = new Set<string>();
  private readonly lastStart = new Map<string, number>();

  constructor(private readonly now: () => number = Date.now) {}

  tryStart(key: string): boolean {
    const last = this.lastStart.get(key);
    if (this.busy.has(key) || (last !== undefined && this.now() - last < CREATE_COOLDOWN_MS))
      return false;
    this.busy.add(key);
    this.lastStart.set(key, this.now());
    return true;
  }

  finish(key: string): void {
    this.busy.delete(key);
    // Forget old entries so the map does not grow forever.
    for (const [k, at] of this.lastStart)
      if (this.now() - at >= CREATE_COOLDOWN_MS && !this.busy.has(k)) this.lastStart.delete(k);
  }
}
