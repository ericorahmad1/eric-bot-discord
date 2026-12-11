import type { Db } from '#core';

export type PanelMode = 'multi' | 'single';

/** Discord allows 5 rows of 5 buttons on one message. */
export const MAX_BUTTONS = 25;

export interface Panel {
  id: number;
  guildId: string;
  /** Number shown to admins, counted per guild: "panel #2". */
  number: number;
  channelId: string;
  /** null when the message is not posted (or was deleted and not posted again yet). */
  messageId: string | null;
  title: string;
  description: string | null;
  mode: PanelMode;
}

export interface PanelButton {
  panelId: number;
  roleId: string;
  label: string;
  emoji: string | null;
  position: number;
}

interface PanelRow {
  id: number;
  guild_id: string;
  number: number;
  channel_id: string;
  message_id: string | null;
  title: string;
  description: string | null;
  mode: PanelMode;
}

interface ButtonRow {
  panel_id: number;
  role_id: string;
  label: string;
  emoji: string | null;
  position: number;
}

const toPanel = (row: PanelRow): Panel => ({
  id: row.id,
  guildId: row.guild_id,
  number: row.number,
  channelId: row.channel_id,
  messageId: row.message_id,
  title: row.title,
  description: row.description,
  mode: row.mode,
});

const toButton = (row: ButtonRow): PanelButton => ({
  panelId: row.panel_id,
  roleId: row.role_id,
  label: row.label,
  emoji: row.emoji,
  position: row.position,
});

export interface NewPanel {
  guildId: string;
  channelId: string;
  title: string;
  description: string | null;
  mode: PanelMode;
  createdBy: string;
  createdAt: number;
}

/** All SQL of the reactionroles module. */
export class PanelRepository {
  constructor(private readonly db: Db) {}

  create(panel: NewPanel): Panel {
    return this.db.transaction(() => {
      const { next } = this.db
        .prepare<[string], { next: number }>(
          'SELECT COALESCE(MAX(number), 0) + 1 AS next FROM reactionroles_panels WHERE guild_id = ?',
        )
        .get(panel.guildId)!;
      const row = this.db
        .prepare<unknown[], PanelRow>(
          `INSERT INTO reactionroles_panels
             (guild_id, number, channel_id, title, description, mode, created_by, created_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?)
           RETURNING *`,
        )
        .get(
          panel.guildId,
          next,
          panel.channelId,
          panel.title,
          panel.description,
          panel.mode,
          panel.createdBy,
          panel.createdAt,
        )!;
      return toPanel(row);
    })();
  }

  byNumber(guildId: string, number: number): Panel | null {
    const row = this.db
      .prepare<[string, number], PanelRow>(
        'SELECT * FROM reactionroles_panels WHERE guild_id = ? AND number = ?',
      )
      .get(guildId, number);
    return row ? toPanel(row) : null;
  }

  byId(id: number): Panel | null {
    const row = this.db
      .prepare<[number], PanelRow>('SELECT * FROM reactionroles_panels WHERE id = ?')
      .get(id);
    return row ? toPanel(row) : null;
  }

  forGuild(guildId: string): Panel[] {
    return this.db
      .prepare<[string], PanelRow>(
        'SELECT * FROM reactionroles_panels WHERE guild_id = ? ORDER BY number',
      )
      .all(guildId)
      .map(toPanel);
  }

  /** Panels that have a button for this role. */
  withRole(guildId: string, roleId: string): Panel[] {
    return this.db
      .prepare<[string, string], PanelRow>(
        `SELECT p.* FROM reactionroles_panels p
           JOIN reactionroles_buttons b ON b.panel_id = p.id
          WHERE p.guild_id = ? AND b.role_id = ?
          ORDER BY p.number`,
      )
      .all(guildId, roleId)
      .map(toPanel);
  }

  setMessage(panelId: number, messageId: string | null): void {
    this.db
      .prepare('UPDATE reactionroles_panels SET message_id = ? WHERE id = ?')
      .run(messageId, panelId);
  }

  delete(panelId: number): void {
    this.db.prepare('DELETE FROM reactionroles_panels WHERE id = ?').run(panelId);
  }

  /** Deletes the panels in a channel and returns how many there were. */
  deleteInChannel(guildId: string, channelId: string): number {
    return this.db
      .prepare('DELETE FROM reactionroles_panels WHERE guild_id = ? AND channel_id = ?')
      .run(guildId, channelId).changes;
  }

  buttons(panelId: number): PanelButton[] {
    return this.db
      .prepare<[number], ButtonRow>(
        'SELECT * FROM reactionroles_buttons WHERE panel_id = ? ORDER BY position',
      )
      .all(panelId)
      .map(toButton);
  }

  button(panelId: number, roleId: string): PanelButton | null {
    const row = this.db
      .prepare<[number, string], ButtonRow>(
        'SELECT * FROM reactionroles_buttons WHERE panel_id = ? AND role_id = ?',
      )
      .get(panelId, roleId);
    return row ? toButton(row) : null;
  }

  addButton(panelId: number, button: Omit<PanelButton, 'panelId' | 'position'>): void {
    this.db
      .prepare(
        `INSERT INTO reactionroles_buttons (panel_id, role_id, label, emoji, position)
         VALUES (?, ?, ?, ?,
           (SELECT COALESCE(MAX(position), 0) + 1 FROM reactionroles_buttons WHERE panel_id = ?))`,
      )
      .run(panelId, button.roleId, button.label, button.emoji, panelId);
  }

  removeButton(panelId: number, roleId: string): boolean {
    return (
      this.db
        .prepare('DELETE FROM reactionroles_buttons WHERE panel_id = ? AND role_id = ?')
        .run(panelId, roleId).changes > 0
    );
  }

  /** Removes a deleted role from every panel of the guild. */
  removeRole(guildId: string, roleId: string): void {
    this.db
      .prepare(
        `DELETE FROM reactionroles_buttons
          WHERE role_id = ?
            AND panel_id IN (SELECT id FROM reactionroles_panels WHERE guild_id = ?)`,
      )
      .run(roleId, guildId);
  }
}
