import { createTestContext, createTestModuleContext, opt, replyText } from '#core/testing';
import type { CommandContext } from '#core';
import { describe, expect, it } from 'vitest';
import { remindCommand } from '../commands/remind.js';
import { remindersCommand } from '../commands/reminders.js';
import module from '../index.js';
import { RemindersRepository } from '../repository.js';

const channel = { id: 'c1' } as unknown as CommandContext['channel'];

const run = async (
  command: { execute?: (ctx: CommandContext) => Promise<void> },
  ctx: CommandContext,
) => {
  if (!command.execute) throw new Error('expected a plain command');
  await command.execute(ctx);
};

const sub = (name: string) => {
  const found = remindersCommand.subcommands?.find((s) => s.name === name);
  if (!found) throw new Error(`no subcommand ${name}`);
  return found;
};

describe('/remind', () => {
  it('saves the reminder and answers only the caller', async () => {
    const moduleCtx = createTestModuleContext(module);
    const ctx = createTestContext({
      module: moduleCtx,
      options: { waktu: opt.string('10m'), pesan: opt.string('minum obat') },
      overrides: { channel },
    });
    await run(remindCommand, ctx);
    expect(ctx.replies[0]?.ephemeral).toBe(true);
    expect(replyText(ctx.replies[0])).toContain('minum obat');
    const saved = new RemindersRepository(moduleCtx.db).active(ctx.guild.id, ctx.user.id);
    expect(saved).toMatchObject([{ channelId: 'c1', content: 'minum obat' }]);
  });

  it('reads a time of several words in the prefix form', async () => {
    const moduleCtx = createTestModuleContext(module);
    const ctx = createTestContext({
      module: moduleCtx,
      source: 'prefix',
      options: { waktu: opt.string('besok'), pesan: opt.string('08:00 rapat pagi') },
      overrides: { channel },
    });
    await run(remindCommand, ctx);
    const saved = new RemindersRepository(moduleCtx.db).active(ctx.guild.id, ctx.user.id);
    expect(saved.map((r) => r.content)).toEqual(['rapat pagi']);
  });

  it('explains a time it cannot read', async () => {
    const moduleCtx = createTestModuleContext(module);
    const slash = createTestContext({
      module: moduleCtx,
      options: { waktu: opt.string('nanti sore'), pesan: opt.string('x') },
      overrides: { channel },
    });
    await run(remindCommand, slash);
    expect(replyText(slash.replies[0])).toContain('Contoh waktu');

    const prefix = createTestContext({
      module: moduleCtx,
      source: 'prefix',
      options: { waktu: opt.string('nanti'), pesan: opt.string('sore ya') },
      overrides: { channel },
    });
    await run(remindCommand, prefix);
    expect(replyText(prefix.replies[0])).toContain('!remind besok 08:00');
    expect(new RemindersRepository(moduleCtx.db).active(slash.guild.id, slash.user.id)).toEqual([]);
  });
});

describe('/reminders', () => {
  it('lists and cancels the caller’s own reminders', async () => {
    const moduleCtx = createTestModuleContext(module);
    const create = createTestContext({
      module: moduleCtx,
      options: { waktu: opt.string('1j'), pesan: opt.string('angkat jemuran') },
      overrides: { channel },
    });
    await run(remindCommand, create);

    const list = createTestContext({ module: moduleCtx });
    await sub('lihat').execute(list);
    expect(replyText(list.replies[0])).toContain('#1');
    expect(replyText(list.replies[0])).toContain('angkat jemuran');

    const stranger = createTestContext({
      module: moduleCtx,
      userId: '200000000000000099',
      options: { nomor: opt.integer(1) },
    });
    await sub('hapus').execute(stranger);
    expect(replyText(stranger.replies[0])).toContain('tidak ada di daftarmu');

    const owner = createTestContext({ module: moduleCtx, options: { nomor: opt.integer(1) } });
    await sub('hapus').execute(owner);
    expect(replyText(owner.replies[0])).toContain('dibatalkan');

    const empty = createTestContext({ module: moduleCtx });
    await sub('lihat').execute(empty);
    expect(replyText(empty.replies[0])).toContain('belum punya pengingat');
  });
});
