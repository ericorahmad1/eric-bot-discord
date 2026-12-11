import { createTestDb, TEST_GUILD_ID } from '#core/testing';
import { describe, expect, it } from 'vitest';
import { checkPanelRole, type PanelRoleFacts } from '../checks.js';
import module from '../index.js';
import { PanelRepository } from '../repository.js';
import { panelMessage, parseEmoji } from '../views.js';

const OTHER_GUILD = '100000000000000009';

function repo() {
  return new PanelRepository(createTestDb([module]));
}

const newPanel = (guildId = TEST_GUILD_ID) => ({
  guildId,
  channelId: '900000000000000001',
  title: 'Game',
  description: null,
  mode: 'multi' as const,
  createdBy: '900000000000000002',
  createdAt: 1,
});

describe('parseEmoji', () => {
  it.each([
    '🎮',
    '👍🏽',
    '🇮🇩',
    '1️⃣',
    '👨‍👩‍👧',
    '❤️',
    '<:kzf:123456789012345678>',
    '<a:dance:123456789012345678>',
  ])('accepts %s', (input) => {
    expect(parseEmoji(input)).toEqual({ ok: true, emoji: input });
  });

  it.each(['abc', '🎮 game', '12', ':smile:', '<:x:1>'])('refuses %s', (input) => {
    expect(parseEmoji(input)).toEqual({ ok: false });
  });

  it('treats empty as no emoji', () => {
    expect(parseEmoji(null)).toEqual({ ok: true, emoji: null });
    expect(parseEmoji('  ')).toEqual({ ok: true, emoji: null });
  });
});

describe('PanelRepository', () => {
  it('numbers panels per guild', () => {
    const r = repo();
    expect(r.create(newPanel()).number).toBe(1);
    expect(r.create(newPanel()).number).toBe(2);
    expect(r.create(newPanel(OTHER_GUILD)).number).toBe(1);
    expect(r.forGuild(TEST_GUILD_ID).map((p) => p.number)).toEqual([1, 2]);
  });

  it('keeps buttons in order and deletes them with the panel', () => {
    const r = repo();
    const panel = r.create(newPanel());
    r.addButton(panel.id, { roleId: 'a', label: 'A', emoji: null });
    r.addButton(panel.id, { roleId: 'b', label: 'B', emoji: '🎮' });
    expect(r.buttons(panel.id).map((b) => [b.roleId, b.position])).toEqual([
      ['a', 1],
      ['b', 2],
    ]);
    expect(r.removeButton(panel.id, 'a')).toBe(true);
    expect(r.removeButton(panel.id, 'a')).toBe(false);
    r.delete(panel.id);
    expect(r.buttons(panel.id)).toEqual([]);
  });

  it('finds and removes a role across panels of one guild only', () => {
    const r = repo();
    const one = r.create(newPanel());
    const other = r.create(newPanel(OTHER_GUILD));
    r.addButton(one.id, { roleId: 'x', label: 'X', emoji: null });
    r.addButton(other.id, { roleId: 'x', label: 'X', emoji: null });
    expect(r.withRole(TEST_GUILD_ID, 'x').map((p) => p.id)).toEqual([one.id]);
    r.removeRole(TEST_GUILD_ID, 'x');
    expect(r.buttons(one.id)).toEqual([]);
    expect(r.buttons(other.id)).toHaveLength(1);
  });

  it('deletes the panels of a deleted channel', () => {
    const r = repo();
    r.create(newPanel());
    expect(r.deleteInChannel(TEST_GUILD_ID, '900000000000000001')).toBe(1);
    expect(r.forGuild(TEST_GUILD_ID)).toEqual([]);
  });
});

describe('panelMessage', () => {
  it('puts at most 5 buttons per row and pings nobody', () => {
    const r = repo();
    const panel = r.create({ ...newPanel(), description: 'Pilih game' });
    for (let i = 0; i < 7; i++) {
      r.addButton(panel.id, { roleId: `9000000000000001${i}`, label: `R${i}`, emoji: null });
    }
    const message = panelMessage({ embedColor: 1 }, panel, r.buttons(panel.id));
    const rows = (message.components ?? []).map(
      (row) => ('toJSON' in row ? row.toJSON() : row) as { components: unknown[] },
    );
    expect(rows.map((row) => row.components.length)).toEqual([5, 2]);
    expect(rows[0]?.components[0]).toMatchObject({
      custom_id: `reactionroles:toggle:${panel.id}:90000000000000010`,
      label: 'R0',
    });
    expect(message.allowedMentions).toEqual({ parse: [] });
    expect(message.embeds[0]?.toJSON().description).toMatch(/^Pilih game\n\n<@&/);
  });

  it('says when the panel has no roles yet', () => {
    const r = repo();
    const panel = r.create(newPanel());
    const message = panelMessage({ embedColor: 1 }, panel, []);
    expect(message.embeds[0]?.toJSON().description).toBe('_Belum ada role._');
    expect(message.components).toEqual([]);
  });
});

describe('checkPanelRole', () => {
  const facts: PanelRoleFacts = {
    guildId: '1',
    roleId: '2',
    managed: false,
    position: 3,
    isStaff: false,
    botTopRole: 10,
    actorTopRole: 5,
  };

  it.each([
    [{}, null],
    [{ roleId: '1' }, 'everyone'],
    [{ managed: true }, 'managed'],
    [{ isStaff: true, actorTopRole: null }, 'staff'],
    [{ position: 10 }, 'above-bot'],
    [{ position: 5 }, 'above-actor'],
    [{ position: 7, actorTopRole: null }, null],
  ] as const)('%o → %s', (patch, problem) => {
    expect(checkPanelRole({ ...facts, ...patch })).toBe(problem);
  });
});
