import type { BotSubcommand } from '#core';
import { createTestContext, createTestModuleContext, opt, replyText } from '#core/testing';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { triggerCommand } from '../commands/trigger.js';
import module from '../index.js';
import { SIGNATURE_HEADER, sign, type TriggerPayload } from '../service.js';
import type { WebhooksSettings } from '../settings.js';

const SECRET = 'k'.repeat(40);
const URL_A = 'https://n8n.example.com/webhook/secret-path-a';

afterEach(() => {
  vi.unstubAllGlobals();
});

function setup(allowHttp = false) {
  const moduleCtx = createTestModuleContext(module, {
    moduleEnv: { WEBHOOK_SIGNING_SECRET: SECRET, WEBHOOK_ALLOW_HTTP: allowHttp ? 'true' : 'false' },
  });
  const run = (name: string, options: Parameters<typeof createTestContext>[0]['options'] = {}) => {
    const ctx = createTestContext({
      module: moduleCtx,
      options,
      access: 'admin',
      overrides: { channel: { id: 'c1', name: 'umum' } as never },
    });
    const sub: BotSubcommand = triggerCommand.subcommands.find((s) => s.name === name)!;
    return sub.execute(ctx).then(() => ctx);
  };
  const settings = () => moduleCtx.settings<WebhooksSettings>('100000000000000001');
  return { run, settings };
}

describe('module', () => {
  it('needs the signing secret, and /trigger is admin and slash only', () => {
    const env = module.env!;
    expect(env.safeParse({}).success).toBe(false);
    expect(env.safeParse({ WEBHOOK_SIGNING_SECRET: 'short' }).success).toBe(false);
    expect(env.parse({ WEBHOOK_SIGNING_SECRET: SECRET })).toEqual({
      WEBHOOK_SIGNING_SECRET: SECRET,
      WEBHOOK_ALLOW_HTTP: 'false',
    });
    expect(triggerCommand.access).toBe('admin');
    expect(triggerCommand.slashOnly).toBe(true);
  });
});

describe('/trigger tambah, hapus, lihat', () => {
  it('adds, replaces and removes triggers, showing URLs masked', async () => {
    const s = setup();
    const added = await s.run('tambah', {
      nama: opt.string('Backup-Harian'),
      url: opt.string(URL_A),
      keterangan: opt.string('Cadangkan database'),
    });
    expect(replyText(added.replies[0])).toContain('ditambahkan');
    expect(replyText(added.replies[0])).toContain('https://n8n.example.com/webhook/••••');
    expect(replyText(added.replies[0])).not.toContain('secret-path-a');
    expect(s.settings().triggers).toEqual([
      { name: 'backup-harian', url: URL_A, description: 'Cadangkan database' },
    ]);

    await s.run('tambah', { nama: opt.string('backup-harian'), url: opt.string(`${URL_A}2`) });
    expect(s.settings().triggers).toEqual([
      { name: 'backup-harian', url: `${URL_A}2`, description: null },
    ]);

    const list = await s.run('lihat');
    expect(JSON.stringify(list.replies[0]!.payload)).not.toContain('secret-path-a');

    await s.run('hapus', { nama: opt.string('backup-harian') });
    expect(s.settings().triggers).toEqual([]);
    const missing = await s.run('hapus', { nama: opt.string('backup-harian') });
    expect(replyText(missing.replies[0])).toContain('tidak ada');
  });

  it('rejects bad names, http without permission, and more than 25 triggers', async () => {
    const s = setup();
    const badName = await s.run('tambah', { nama: opt.string('a b'), url: opt.string(URL_A) });
    expect(replyText(badName.replies[0])).toContain('huruf kecil');
    const http = await s.run('tambah', {
      nama: opt.string('lokal'),
      url: opt.string('http://n8n:5678/webhook/x'),
    });
    expect(replyText(http.replies[0])).toContain('https://');
    expect(s.settings().triggers).toEqual([]);

    const lokal = setup(true);
    await lokal.run('tambah', {
      nama: opt.string('lokal'),
      url: opt.string('http://n8n:5678/webhook/x'),
    });
    expect(lokal.settings().triggers).toHaveLength(1);

    for (let i = 1; i < 25; i++) {
      await lokal.run('tambah', { nama: opt.string(`t${i}`), url: opt.string(URL_A) });
    }
    const full = await lokal.run('tambah', { nama: opt.string('t99'), url: opt.string(URL_A) });
    expect(replyText(full.replies[0])).toContain('Maksimal 25');
  });
});

describe('/trigger kirim', () => {
  it('sends a signed payload about the caller and shows the answer', async () => {
    const fetch = vi.fn<typeof globalThis.fetch>(() =>
      Promise.resolve(
        new Response(JSON.stringify({ message: 'Backup dimulai' }), {
          status: 200,
          headers: { 'content-type': 'application/json' },
        }),
      ),
    );
    vi.stubGlobal('fetch', fetch);
    const s = setup();
    await s.run('tambah', { nama: opt.string('backup'), url: opt.string(URL_A) });
    const ctx = await s.run('kirim', {
      nama: opt.string('backup'),
      pesan: opt.string('  sekarang '),
    });

    expect(ctx.deferred).toBe(true);
    const [url, init] = fetch.mock.calls[0]!;
    expect(url).toBe(URL_A);
    const body = init!.body as string;
    const payload = JSON.parse(body) as TriggerPayload;
    expect(payload).toMatchObject({
      event: 'trigger',
      trigger: 'backup',
      message: 'sekarang',
      guild: { name: 'Test Guild' },
      channel: { id: 'c1', name: 'umum' },
      user: { username: 'tester' },
      bot: 'test-bot',
    });
    const headers = init!.headers as Record<string, string>;
    const timestamp = Number(headers['x-signature-timestamp']);
    expect(headers[SIGNATURE_HEADER]).toBe(`sha256=${sign(SECRET, timestamp, body)}`);

    expect(replyText(ctx.replies[0])).toContain('terkirim (HTTP 200)');
    expect(JSON.stringify(ctx.replies[0]!.payload)).toContain('Backup dimulai');
    expect(ctx.replies[0]!.ephemeral).toBe(true);
  });

  it('explains failures and unknown triggers', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(() => Promise.resolve(new Response(null, { status: 500 }))),
    );
    const s = setup();
    await s.run('tambah', { nama: opt.string('backup'), url: opt.string(URL_A) });
    const failed = await s.run('kirim', { nama: opt.string('backup') });
    expect(replyText(failed.replies[0])).toContain('HTTP 500');

    const unknown = await s.run('kirim', { nama: opt.string('lain') });
    expect(replyText(unknown.replies[0])).toContain('tidak ada');
  });
});
