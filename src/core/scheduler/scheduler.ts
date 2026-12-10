import type { Logger } from '../utils/logger.js';

export interface ScheduledTask {
  name: string;
  intervalMs: number;
  runOnStart?: boolean;
  run(): void | Promise<void>;
}

/**
 * Minimal in-process scheduler. A run that is still busy is skipped rather
 * than overlapped, and a failing run is logged without stopping the timer.
 */
export class Scheduler {
  private readonly timers: NodeJS.Timeout[] = [];
  private readonly running = new Set<string>();

  constructor(private readonly logger: Logger) {}

  start(tasks: readonly ScheduledTask[]): void {
    for (const task of tasks) {
      if (task.intervalMs < 1_000)
        throw new Error(`Job "${task.name}" interval must be at least 1s`);
      const tick = () => void this.runOnce(task);
      if (task.runOnStart) tick();
      this.timers.push(setInterval(tick, task.intervalMs));
    }
  }

  async runOnce(task: ScheduledTask): Promise<void> {
    if (this.running.has(task.name)) {
      this.logger.warn({ job: task.name }, 'job still running, skipping this tick');
      return;
    }
    this.running.add(task.name);
    try {
      await task.run();
    } catch (error) {
      this.logger.error({ err: error, job: task.name }, 'job failed');
    } finally {
      this.running.delete(task.name);
    }
  }

  stop(): void {
    for (const timer of this.timers) clearInterval(timer);
    this.timers.length = 0;
  }
}
