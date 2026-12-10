import { defineJob } from '#core';
import { AuditRepository } from '../repository.js';

const DAY_MS = 86_400_000;

/** Deletes entries older than `botConfig.audit.retentionDays` (Eric 180, Kazawa 30). */
export const retentionJob = defineJob({
  name: 'retention',
  intervalMs: DAY_MS,
  runOnStart: true,
  run(ctx) {
    const cutoff = Date.now() - ctx.botConfig.audit.retentionDays * DAY_MS;
    const deleted = new AuditRepository(ctx.db).deleteOlderThan(cutoff);
    if (deleted > 0) ctx.logger.info({ deleted }, 'old audit entries removed');
  },
});
