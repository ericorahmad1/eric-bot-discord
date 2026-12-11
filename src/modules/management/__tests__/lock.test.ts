import type { PermissionsString } from 'discord.js';
import { describe, expect, it } from 'vitest';
import { alreadyClosed, lockFlags, setAll, snapshot } from '../lock.js';

const bits = (flags: PermissionsString[]) => ({
  has: (flag: PermissionsString) => flags.includes(flag),
});

describe('snapshot', () => {
  it('records allow, deny and inherit per flag', () => {
    const result = snapshot({ allow: bits(['ViewChannel']), deny: bits(['SendMessages']) }, [
      'ViewChannel',
      'SendMessages',
      'EmbedLinks',
    ]);
    expect(result).toEqual({
      existed: true,
      flags: { ViewChannel: true, SendMessages: false, EmbedLinks: null },
    });
  });

  it('notes a missing overwrite', () => {
    expect(snapshot(undefined, ['SendMessages'])).toEqual({
      existed: false,
      flags: { SendMessages: null },
    });
  });
});

describe('lockFlags', () => {
  it('blocks joining voice and writing text', () => {
    expect(lockFlags(true)[0]).toBe('Connect');
    expect(lockFlags(false)).toContain('CreatePublicThreads');
  });
});

describe('alreadyClosed', () => {
  it('is true when members are already denied from writing', () => {
    const flags = lockFlags(false);
    expect(
      alreadyClosed(snapshot({ allow: bits([]), deny: bits(['SendMessages']) }, flags), flags),
    ).toBe(true);
    expect(alreadyClosed(snapshot(undefined, flags), flags)).toBe(false);
  });
});

it('setAll builds overwrite options', () => {
  expect(setAll(['SendMessages', 'Connect'], false)).toEqual({
    SendMessages: false,
    Connect: false,
  });
});
