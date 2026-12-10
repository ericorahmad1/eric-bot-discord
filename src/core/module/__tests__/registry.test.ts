import { GatewayIntentBits, PermissionFlagsBits } from 'discord.js';
import { describe, expect, it } from 'vitest';
import { z } from 'zod';
import { EnvError } from '../../config/env.js';
import { defineModule, moduleTitle } from '../define.js';
import { ModuleRegistry } from '../registry.js';

const noop = () => Promise.resolve();

const music = defineModule({
  name: 'music',
  description: 'Music',
  intents: [GatewayIntentBits.GuildVoiceStates],
  permissions: [PermissionFlagsBits.Connect],
  env: z.object({
    LAVALINK_PASSWORD: z.string().min(8),
    LAVALINK_PORT: z.coerce.number().int().default(2333),
  }),
  commands: [{ name: 'play', description: 'Play', aliases: ['p'], execute: noop }],
});

const plain = defineModule({ name: 'plain', description: 'Plain', defaultEnabled: false });

describe('ModuleRegistry', () => {
  it('marks a module unavailable when its env is missing, without failing', () => {
    const registry = new ModuleRegistry([music, plain], {});
    expect(registry.isAvailable('music')).toBe(false);
    expect(registry.unavailableReason('music')).toBe('LAVALINK_PASSWORD belum diisi');
    expect(registry.intents()).not.toContain(GatewayIntentBits.GuildVoiceStates);
    expect(registry.stateFor('music', null)).toBe('unavailable');
  });

  it('parses module env when present', () => {
    const registry = new ModuleRegistry([music], { LAVALINK_PASSWORD: 'secret-pass' });
    expect(registry.isAvailable('music')).toBe(true);
    expect(registry.getModuleEnv('music')).toEqual({
      LAVALINK_PASSWORD: 'secret-pass',
      LAVALINK_PORT: 2333,
    });
    expect(registry.intents()).toContain(GatewayIntentBits.GuildVoiceStates);
    expect(registry.permissions() & PermissionFlagsBits.Connect).toBe(PermissionFlagsBits.Connect);
  });

  it('refuses to start when env is present but invalid', () => {
    expect(() => new ModuleRegistry([music], { LAVALINK_PASSWORD: 'short' })).toThrow(EnvError);
  });

  it('treats empty env values as missing', () => {
    const registry = new ModuleRegistry([music], { LAVALINK_PASSWORD: '  ' });
    expect(registry.isAvailable('music')).toBe(false);
  });

  it('indexes commands and aliases, rejecting clashes', () => {
    const registry = new ModuleRegistry([music], { LAVALINK_PASSWORD: 'secret-pass' });
    expect(registry.findCommand('P')?.module).toBe('music');
    const clash = defineModule({
      name: 'other',
      description: 'x',
      commands: [{ name: 'p', description: 'x', execute: noop }],
    });
    expect(() => new ModuleRegistry([music, clash], {})).toThrow(/clashes/);
  });

  it('rejects duplicate and reserved module names', () => {
    expect(() => new ModuleRegistry([plain, plain], {})).toThrow(/twice/);
    expect(
      () => new ModuleRegistry([defineModule({ name: 'framework', description: 'x' })], {}),
    ).toThrow(/reserved/);
  });

  it('resolves the effective switch per guild', () => {
    const always = defineModule({ name: 'core', description: 'c', alwaysEnabled: true });
    const registry = new ModuleRegistry([always, plain], {});
    expect(registry.stateFor('core', false)).toBe('enabled');
    expect(registry.stateFor('plain', null)).toBe('disabled');
    expect(registry.stateFor('plain', true)).toBe('enabled');
    expect(registry.stateFor('missing', true)).toBe('unavailable');
  });

  it('validates module names', () => {
    expect(() => defineModule({ name: 'Bad Name', description: 'x' })).toThrow();
  });
});

describe('moduleTitle', () => {
  it('shows the label and emoji instead of the internal name', () => {
    expect(moduleTitle({ name: 'core', label: 'Umum', emoji: '🧭' })).toBe('🧭 Umum');
    expect(moduleTitle({ name: 'music', label: 'Musik' })).toBe('Musik');
    expect(moduleTitle({ name: 'plain' })).toBe('plain');
  });
});
