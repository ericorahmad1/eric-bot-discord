import { describe as group, expect, it } from 'vitest';
import type { AuditEntry, AuditType } from '../types.js';
import { describe, historyLine, quoteText } from '../views.js';

const G = 'guild';
const ALL: AuditType[] = [
  'message.deleted',
  'message.edited',
  'message.bulkDeleted',
  'member.joined',
  'member.left',
  'member.rolesChanged',
  'member.nicknameChanged',
  'voice.joined',
  'voice.left',
  'voice.moved',
  'role.created',
  'role.deleted',
  'role.updated',
  'channel.created',
  'channel.deleted',
  'channel.updated',
  'ban.added',
  'ban.removed',
  'moderation.warn',
  'moderation.timeout',
  'moderation.untimeout',
  'moderation.kick',
  'moderation.ban',
  'moderation.warningRevoked',
  'moderation.purged',
  'management.roleAdded',
  'management.roleRemoved',
  'management.channelLocked',
  'management.channelUnlocked',
  'management.slowmode',
  'management.announced',
  'command.denied',
];

group('describe', () => {
  it.each(ALL)('%s has a title and text even without data', (type) => {
    const result = describe({ guildId: G, type });
    expect(result.title.length).toBeGreaterThan(0);
    expect(result.description.length).toBeGreaterThan(0);
  });

  it('shows deleted message text as a quote', () => {
    const entry: AuditEntry = {
      guildId: G,
      type: 'message.deleted',
      targetId: '1',
      channelId: '2',
      data: { content: 'halo\nsemua', attachments: ['a.png'] },
    };
    expect(describe(entry).description).toBe(
      'Pesan dari <@1> di <#2>\n> halo\n> semua\nLampiran: a.png',
    );
  });

  it('explains when the text is hidden or unknown', () => {
    expect(
      describe({ guildId: G, type: 'message.deleted', data: { contentHidden: true } }).description,
    ).toMatch(/tidak disimpan/);
    expect(
      describe({ guildId: G, type: 'message.deleted', data: { partial: true, content: null } })
        .description,
    ).toMatch(/cache bot/);
  });

  it('names the moderator and the reason', () => {
    const text = describe({
      guildId: G,
      type: 'moderation.timeout',
      actorId: 'm',
      targetId: 't',
      data: { reason: 'flood', durationMs: 600_000 },
    }).description;
    expect(text).toBe('<@t> oleh <@m> selama 10 menit\nAlasan: flood');
  });

  it('builds a one-line history entry', () => {
    const line = historyLine({
      id: 1,
      guildId: G,
      type: 'member.joined',
      targetId: 't',
      data: { username: 'budi' },
      createdAt: 1_000_000,
    });
    expect(line).toBe('<t:1000:f> · **📥 Member masuk** · <@t> (budi)');
  });
});

group('quoteText', () => {
  it('quotes every line and clips long text', () => {
    expect(quoteText('a\nb')).toBe('> a\n> b');
    expect(quoteText('x'.repeat(10), 4)).toBe('> xxxx…');
  });
});
