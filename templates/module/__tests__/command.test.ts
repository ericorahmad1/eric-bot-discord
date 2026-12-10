import { createTestContext, createTestModuleContext, opt, replyText } from '#core/testing';
import { describe, expect, it } from 'vitest';
import { helloCommand } from '../commands/hello.js';
import module from '../index.js';

describe('/__module__', () => {
  it('replies with the configured greeting', async () => {
    const moduleCtx = createTestModuleContext(module);
    const ctx = createTestContext({ module: moduleCtx, options: { nama: opt.string('Rin') } });
    if (!helloCommand.execute) throw new Error('expected a plain command');
    await helloCommand.execute(ctx);
    expect(replyText(ctx.replies[0])).toBe('Halo, Rin!');
  });
});
