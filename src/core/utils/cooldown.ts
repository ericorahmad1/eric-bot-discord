/** In-memory per-key cooldowns, e.g. key = `${userId}:${command}`. */
export class Cooldowns {
  private readonly until = new Map<string, number>();

  constructor(private readonly now: () => number = Date.now) {}

  /** Returns remaining milliseconds when still cooling down, otherwise starts the cooldown and returns 0. */
  hit(key: string, durationMs: number): number {
    if (durationMs <= 0) return 0;
    const current = this.now();
    const end = this.until.get(key);
    if (end !== undefined && end > current) return end - current;
    this.until.set(key, current + durationMs);
    if (this.until.size > 5_000) this.sweep(current);
    return 0;
  }

  private sweep(current: number): void {
    for (const [key, end] of this.until) if (end <= current) this.until.delete(key);
  }
}
