import { createFakeClock, createTestDb, createTestModuleContext } from '#core/testing';
import type { ModuleContext } from '#core';
import { describe, expect, it, vi } from 'vitest';
import module from '../index.js';
import { deliverDue } from '../jobs.js';
import { RemindersRepository } from '../repository.js';
import { KEEP_DELIVERED_MS, MAX_ACTIVE, RemindersService } from '../service.js';

const MIN = 60_000;
const base = { guildId: 'g1', channelId: 'c1', userId: 'u1', timeZone: 'Asia/Jakarta' };

function setup() {
  const db = createTestDb([module]);
  const clock = createFakeClock();
  const repo = new RemindersRepository(db);
  return { db, clock, repo, service: new RemindersService(repo, clock.now) };
}

describe('RemindersService', () => {
  it('creates a reminder and lists it, soonest first', () => {
    const { service, clock } = setup();
    const later = service.create({ ...base, when: '2j', content: '  angkat jemuran  ' });
    const sooner = service.create({ ...base, when: '10m', content: 'minum' });
    expect(later).toMatchObject({ ok: true, reminder: { content: 'angkat jemuran' } });
    expect(sooner.ok && sooner.reminder.remindAt).toBe(clock.now() + 10 * MIN);
    expect(service.list('g1', 'u1').map((r) => r.content)).toEqual(['minum', 'angkat jemuran']);
    expect(service.list('g1', 'other')).toEqual([]);
    expect(service.list('g2', 'u1')).toEqual([]);
  });

  it('explains bad input', () => {
    const { service } = setup();
    expect(service.create({ ...base, when: 'nanti', content: 'x' })).toEqual({
      ok: false,
      error: 'format',
    });
    expect(service.create({ ...base, when: '10m', content: '   ' })).toEqual({
      ok: false,
      error: 'empty',
    });
    expect(service.create({ ...base, when: '20s', content: 'x' })).toEqual({
      ok: false,
      error: 'too-soon',
    });
  });

  it(`allows at most ${MAX_ACTIVE} active reminders per member and server`, () => {
    const { service } = setup();
    for (let i = 0; i < MAX_ACTIVE; i++) service.create({ ...base, when: '10m', content: `#${i}` });
    expect(service.create({ ...base, when: '10m', content: 'satu lagi' })).toEqual({
      ok: false,
      error: 'too-many',
    });
    expect(service.create({ ...base, guildId: 'g2', when: '10m', content: 'x' }).ok).toBe(true);
  });

  it('cancels only the member’s own active reminder', () => {
    const { service } = setup();
    const created = service.create({ ...base, when: '10m', content: 'x' });
    if (!created.ok) throw new Error('expected a reminder');
    expect(service.cancel('g1', 'someone-else', created.reminder.id)).toBe(false);
    expect(service.cancel('g2', 'u1', created.reminder.id)).toBe(false);
    expect(service.cancel('g1', 'u1', created.reminder.id)).toBe(true);
    expect(service.cancel('g1', 'u1', created.reminder.id)).toBe(false);
  });

  it('reports lateness only past the grace period', () => {
    const { service, clock } = setup();
    const created = service.create({ ...base, when: '10m', content: 'x' });
    if (!created.ok) throw new Error('expected a reminder');
    clock.advance(11 * MIN);
    expect(service.lateBy(created.reminder)).toBe(0);
    clock.advance(30 * MIN);
    expect(service.lateBy(created.reminder)).toBe(31 * MIN);
  });

  it('deletes delivered reminders after a week', () => {
    const { service, repo, clock } = setup();
    const created = service.create({ ...base, when: '10m', content: 'x' });
    if (!created.ok) throw new Error('expected a reminder');
    repo.markDelivered(created.reminder.id, clock.now());
    expect(service.cleanup()).toBe(0);
    clock.advance(KEEP_DELIVERED_MS + 1);
    expect(service.cleanup()).toBe(1);
  });
});

describe('deliverDue', () => {
  function fakeDiscord(options: { channel?: 'ok' | 'missing' | 'fails' } = {}) {
    const channelSend = vi.fn(() =>
      options.channel === 'fails' ? Promise.reject(new Error('Missing Access')) : Promise.resolve(),
    );
    const dmSend = vi.fn(() => Promise.resolve());
    const client = {
      channels: {
        fetch: vi.fn(() =>
          Promise.resolve(
            options.channel === 'missing' ? null : { isSendable: () => true, send: channelSend },
          ),
        ),
      },
      users: { fetch: vi.fn(() => Promise.resolve({ send: dmSend })) },
    };
    return { client, channelSend, dmSend };
  }

  function context(
    client: unknown,
    options: { enabled?: boolean; handles?: boolean } = {},
  ): { ctx: ModuleContext; repo: RemindersRepository } {
    const base = createTestModuleContext(module, { enabled: options.enabled ?? true });
    const ctx = {
      ...base,
      client,
      handlesGuild: () => options.handles ?? true,
    } as unknown as ModuleContext;
    return { ctx, repo: new RemindersRepository(base.db) };
  }

  const add = (repo: RemindersRepository, remindAt: number) =>
    repo.add({
      guildId: 'g1',
      channelId: 'c1',
      userId: 'u1',
      content: 'minum obat',
      remindAt,
      createdAt: remindAt - 10 * MIN,
    });

  it('sends a due reminder once, pinging only its owner', async () => {
    const discord = fakeDiscord();
    const { ctx, repo } = context(discord.client);
    const clock = createFakeClock();
    add(repo, clock.now());
    add(repo, clock.now() + 5 * MIN);

    await deliverDue(ctx, clock.now);
    await deliverDue(ctx, clock.now);

    expect(discord.channelSend).toHaveBeenCalledTimes(1);
    const sent = discord.channelSend.mock.calls[0] as unknown as [
      { content: string; allowedMentions: unknown },
    ];
    expect(sent[0].allowedMentions).toEqual({ users: ['u1'] });
    expect(sent[0].content).toContain('<@u1>');
    expect(sent[0].content).toContain('> minum obat');
    expect(sent[0].content).not.toContain('Terlambat');
    expect(repo.active('g1', 'u1')).toHaveLength(1);
  });

  it('notes when a reminder is sent late', async () => {
    const discord = fakeDiscord();
    const { ctx, repo } = context(discord.client);
    const clock = createFakeClock();
    add(repo, clock.now() - 90 * MIN);
    await deliverDue(ctx, clock.now);
    const sent = discord.channelSend.mock.calls[0] as unknown as [{ content: string }];
    expect(sent[0].content).toContain('Terlambat 1 jam 30 menit');
  });

  it('falls back to a DM when the channel is gone or refuses', async () => {
    for (const channel of ['missing', 'fails'] as const) {
      const discord = fakeDiscord({ channel });
      const { ctx, repo } = context(discord.client);
      const clock = createFakeClock();
      add(repo, clock.now());
      await deliverDue(ctx, clock.now);
      expect(discord.dmSend).toHaveBeenCalledTimes(1);
      const sent = discord.dmSend.mock.calls[0] as unknown as [{ content: string }];
      expect(sent[0].content).toContain('lewat DM');
      expect(repo.active('g1', 'u1')).toHaveLength(0);
    }
  });

  it('waits while the module is off, and skips guilds of the other process', async () => {
    for (const options of [{ enabled: false }, { handles: false }]) {
      const discord = fakeDiscord();
      const { ctx, repo } = context(discord.client, options);
      const clock = createFakeClock();
      add(repo, clock.now());
      await deliverDue(ctx, clock.now);
      expect(discord.channelSend).not.toHaveBeenCalled();
      expect(repo.active('g1', 'u1')).toHaveLength(1);
    }
  });
});
