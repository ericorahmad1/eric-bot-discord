import type { CommandContext, ModuleContext } from '#core';
import {
  createTestContext,
  createTestModuleContext,
  opt,
  replyText,
  TEST_GUILD_ID,
} from '#core/testing';
import { Collection, type GuildBasedChannel, type GuildMember } from 'discord.js';
import { describe, expect, it, vi, type Mock } from 'vitest';
import { tempvoiceCommand } from '../commands/tempvoice.js';
import { vcCommand } from '../commands/vc.js';
import { events } from '../events.js';
import module from '../index.js';
import { TempVoiceRepository } from '../repository.js';
import { SWEEP_GRACE_MS } from '../service.js';
import type { TempVoiceSettings } from '../settings.js';
import { onHubJoin, removeIfEmpty, sweep } from '../voice.js';

const G = TEST_GUILD_ID;

interface FakeMember {
  id: string;
  displayName: string;
  user: { bot: boolean; username: string };
  guild: FakeGuild;
  voice: { channel: FakeChannel | null; setChannel: Mock<(target: FakeChannel) => Promise<void>> };
}

interface FakeChannel {
  id: string;
  name: string;
  parentId: string | null;
  parent: { name: string } | null;
  bitrate: number;
  members: Collection<string, FakeMember>;
  isVoiceBased: () => boolean;
  isThread: () => boolean;
  permissionsFor: () => { has: () => boolean };
  lockPermissions: ReturnType<typeof vi.fn>;
  permissionOverwrites: { edit: ReturnType<typeof vi.fn> };
  delete: ReturnType<typeof vi.fn>;
  setUserLimit: ReturnType<typeof vi.fn>;
  setName: ReturnType<typeof vi.fn>;
}

interface FakeGuild {
  id: string;
  members: { me: object };
  roles: { everyone: { id: string } };
  channels: {
    cache: Collection<string, FakeChannel>;
    create: Mock<(input: { name: string }) => Promise<FakeChannel>>;
  };
}

function world(options: { canManage?: boolean } = {}) {
  const channels = new Collection<string, FakeChannel>();
  const guild: FakeGuild = {
    id: G,
    members: { me: {} },
    roles: { everyone: { id: G } },
    channels: {
      cache: channels,
      create: vi.fn<(input: { name: string }) => Promise<FakeChannel>>(),
    },
  };
  const channel = (id: string, voice = true, parent = true): FakeChannel => {
    const made: FakeChannel = {
      id,
      name: id,
      parentId: parent ? 'cat' : null,
      parent: parent ? { name: 'Nongkrong' } : null,
      bitrate: 64_000,
      members: new Collection(),
      isVoiceBased: () => voice,
      isThread: () => false,
      permissionsFor: () => ({ has: () => options.canManage ?? true }),
      lockPermissions: vi.fn(() => Promise.resolve()),
      permissionOverwrites: { edit: vi.fn(() => Promise.resolve()) },
      delete: vi.fn(() => {
        channels.delete(id);
        return Promise.resolve();
      }),
      setUserLimit: vi.fn(() => Promise.resolve()),
      setName: vi.fn(() => Promise.resolve()),
    };
    channels.set(id, made);
    return made;
  };
  let next = 0;
  guild.channels.create.mockImplementation((input: { name: string }) => {
    const made = channel(`temp${++next}`);
    made.name = input.name;
    return Promise.resolve(made);
  });
  const member = (id: string, name = id, bot = false): FakeMember => {
    const m: FakeMember = {
      id,
      displayName: name,
      user: { bot, username: name },
      guild,
      voice: { channel: null, setChannel: vi.fn<(target: FakeChannel) => Promise<void>>() },
    };
    m.voice.setChannel.mockImplementation((target: FakeChannel) => {
      m.voice.channel?.members.delete(id);
      target.members.set(id, m);
      m.voice.channel = target;
      return Promise.resolve();
    });
    return m;
  };

  const base = createTestModuleContext(module);
  base.guilds.ensure(G, 'Test Guild', { prefix: '!' });
  const ctx = {
    ...base,
    client: { guilds: { cache: new Map([[G, guild]]) } },
  } as unknown as ModuleContext;
  const repo = new TempVoiceRepository(base.db);
  const hub = channel('hub');
  base.saveSettings(G, { hubChannelId: 'hub' });
  return { ctx, base, repo, guild, hub, channel, member };
}

const asMember = (m: FakeMember) => m as unknown as GuildMember;
const asChannel = (c: FakeChannel) => c as unknown as Parameters<typeof removeIfEmpty>[1];

describe('onHubJoin', () => {
  it('makes a channel next to the hub and moves the member in', async () => {
    const w = world();
    const rin = w.member('rin', 'Rin');
    await onHubJoin(w.ctx, asMember(rin), asChannel(w.hub));
    expect(w.guild.channels.create).toHaveBeenCalledWith(
      expect.objectContaining({ name: '🔊 Rin', parent: 'cat', userLimit: 0, bitrate: 64_000 }),
    );
    const made = rin.voice.channel!;
    expect(made.id).toBe('temp1');
    expect(made.lockPermissions).toHaveBeenCalled();
    expect(made.permissionOverwrites.edit).toHaveBeenCalledWith('rin', {
      ViewChannel: true,
      Connect: true,
    });
    expect(w.repo.get('temp1')).toMatchObject({ ownerId: 'rin', guildId: G });
  });

  it('moves an owner back into their channel instead of making another', async () => {
    const w = world();
    const rin = w.member('rin');
    await onHubJoin(w.ctx, asMember(rin), asChannel(w.hub));
    rin.voice.channel = w.hub;
    await onHubJoin(w.ctx, asMember(rin), asChannel(w.hub));
    expect(w.guild.channels.create).toHaveBeenCalledTimes(1);
    expect(rin.voice.channel.id).toBe('temp1');
  });

  it('deletes the channel when the member left before the move', async () => {
    const w = world();
    const rin = w.member('rin');
    rin.voice.setChannel.mockRejectedValue(new Error('Target user is not connected to voice.'));
    await onHubJoin(w.ctx, asMember(rin), asChannel(w.hub));
    expect(w.guild.channels.cache.has('temp1')).toBe(false);
    expect(w.repo.get('temp1')).toBeNull();
  });

  it('does nothing without the needed permissions', async () => {
    const w = world({ canManage: false });
    await onHubJoin(w.ctx, asMember(w.member('rin')), asChannel(w.hub));
    expect(w.guild.channels.create).not.toHaveBeenCalled();
  });
});

describe('cleanup', () => {
  it('deletes a temp channel when only bots are left', async () => {
    const w = world();
    const rin = w.member('rin');
    await onHubJoin(w.ctx, asMember(rin), asChannel(w.hub));
    const made = rin.voice.channel!;
    made.members.set('music', w.member('music', 'Bot', true));
    await removeIfEmpty(w.ctx, asChannel(made));
    expect(made.delete).not.toHaveBeenCalled();
    made.members.delete('rin');
    await removeIfEmpty(w.ctx, asChannel(made));
    expect(made.delete).toHaveBeenCalled();
    expect(w.repo.get(made.id)).toBeNull();
  });

  it('never deletes channels it did not make', async () => {
    const w = world();
    await removeIfEmpty(w.ctx, asChannel(w.hub));
    expect(w.hub.delete).not.toHaveBeenCalled();
  });

  it('sweeps: forgets deleted channels, deletes old empty ones, spares young ones', async () => {
    const w = world();
    const now = Date.now();
    w.channel('old-empty');
    w.channel('young-empty');
    w.repo.add({
      channelId: 'old-empty',
      guildId: G,
      ownerId: 'a',
      createdAt: now - SWEEP_GRACE_MS,
    });
    w.repo.add({ channelId: 'young-empty', guildId: G, ownerId: 'b', createdAt: now });
    w.repo.add({ channelId: 'gone', guildId: G, ownerId: 'c', createdAt: now - SWEEP_GRACE_MS });
    await sweep(w.ctx, now);
    expect(w.repo.all().map((c) => c.channelId)).toEqual(['young-empty']);
  });

  it('switches off when the hub is deleted', () => {
    const w = world();
    const handler = events.find((e) => e.event === 'channelDelete');
    (handler?.handle as (c: ModuleContext, ch: unknown) => void)(w.ctx, {
      id: 'hub',
      guild: { id: G },
      isDMBased: () => false,
    });
    expect(w.base.settings<TempVoiceSettings>(G).hubChannelId).toBeNull();
  });
});

describe('/vc', () => {
  const sub = (name: string) => vcCommand.subcommands.find((s) => s.name === name)!;

  function caller(w: ReturnType<typeof world>, who: FakeMember, extra: object = {}) {
    return createTestContext({
      module: w.ctx,
      userId: who.id,
      overrides: {
        member: who as unknown as CommandContext['member'],
        guild: w.guild as unknown as CommandContext['guild'],
      },
      ...extra,
    });
  }

  it('asks to join a temp channel first', async () => {
    const w = world();
    const ctx = caller(w, w.member('rin'), { options: { jumlah: opt.integer(3) } });
    await sub('limit').execute(ctx);
    expect(replyText(ctx.replies[0])).toContain('Masuk dulu');
  });

  it('lets only the owner change it, and others take over once the owner left', async () => {
    const w = world();
    const rin = w.member('rin');
    const budi = w.member('budi');
    await onHubJoin(w.ctx, asMember(rin), asChannel(w.hub));
    const made = rin.voice.channel!;
    await budi.voice.setChannel(made);

    const refused = caller(w, budi, { options: { jumlah: opt.integer(3) } });
    await sub('limit').execute(refused);
    expect(replyText(refused.replies[0])).toContain('Hanya pemilik');

    const early = caller(w, budi);
    await sub('ambil').execute(early);
    expect(replyText(early.replies[0])).toContain('masih ada');

    made.members.delete('rin');
    const claim = caller(w, budi);
    await sub('ambil').execute(claim);
    expect(w.repo.get(made.id)?.ownerId).toBe('budi');

    const limit = caller(w, budi, { options: { jumlah: opt.integer(3) } });
    await sub('limit').execute(limit);
    expect(made.setUserLimit).toHaveBeenCalledWith(3);
  });

  it('locks for everyone except who is inside', async () => {
    const w = world();
    const rin = w.member('rin');
    await onHubJoin(w.ctx, asMember(rin), asChannel(w.hub));
    const made = rin.voice.channel!;
    const ctx = caller(w, rin);
    await sub('kunci').execute(ctx);
    expect(made.permissionOverwrites.edit).toHaveBeenCalledWith(w.guild.roles.everyone, {
      Connect: false,
    });
    const unlock = caller(w, rin);
    await sub('buka').execute(unlock);
    expect(made.permissionOverwrites.edit).toHaveBeenLastCalledWith(w.guild.roles.everyone, {
      Connect: null,
    });
  });
});

describe('/tempvoice hub', () => {
  const hubSub = tempvoiceCommand.subcommands.find((s) => s.name === 'hub')!;

  it('accepts a voice channel and refuses others', async () => {
    const w = world();
    const text = w.channel('text', false);
    const refused = createTestContext({
      module: w.ctx,
      options: { channel: opt.channel(text as unknown as GuildBasedChannel) },
      overrides: { guild: w.guild as unknown as CommandContext['guild'] },
    });
    await hubSub.execute(refused);
    expect(replyText(refused.replies[0])).toContain('harus berupa voice channel');

    const voice = w.channel('lobby');
    const ok = createTestContext({
      module: w.ctx,
      options: { channel: opt.channel(voice as unknown as GuildBasedChannel) },
      overrides: { guild: w.guild as unknown as CommandContext['guild'] },
    });
    await hubSub.execute(ok);
    expect(w.base.settings<TempVoiceSettings>(G).hubChannelId).toBe('lobby');

    const off = createTestContext({
      module: w.ctx,
      overrides: { guild: w.guild as unknown as CommandContext['guild'] },
    });
    await hubSub.execute(off);
    expect(w.base.settings<TempVoiceSettings>(G).hubChannelId).toBeNull();
  });
});
