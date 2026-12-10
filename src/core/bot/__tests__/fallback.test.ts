import { DiscordAPIError, RESTJSONErrorCodes, type ChatInputCommandInteraction } from 'discord.js';
import { describe, expect, it, vi } from 'vitest';
import { createSilentLogger } from '../../utils/logger.js';
import { createFallbackResponder } from '../fallback.js';

const apiError = (code: number) =>
  new DiscordAPIError({ code, message: 'x' }, code, 400, 'POST', '/interactions', {});

function interaction(reply: () => Promise<unknown>) {
  return {
    guildId: 'g',
    commandName: 'ping',
    reply: vi.fn(reply),
  } as unknown as ChatInputCommandInteraction & {
    reply: ReturnType<typeof vi.fn>;
  };
}

describe('createFallbackResponder', () => {
  const respond = createFallbackResponder({
    message: 'Sedang maintenance',
    logger: createSilentLogger(),
    sleep: () => Promise.resolve(),
  });

  it('answers with the maintenance message when nobody else did', async () => {
    const i = interaction(() => Promise.resolve());
    await respond(i);
    expect(JSON.stringify(i.reply.mock.calls)).toContain('Sedang maintenance');
  });

  it('stays quiet when the other process already answered', async () => {
    await expect(
      respond(
        interaction(() =>
          Promise.reject(apiError(RESTJSONErrorCodes.InteractionHasAlreadyBeenAcknowledged)),
        ),
      ),
    ).resolves.toBeUndefined();
    await expect(
      respond(interaction(() => Promise.reject(apiError(RESTJSONErrorCodes.UnknownInteraction)))),
    ).resolves.toBeUndefined();
  });

  it('surfaces other errors', async () => {
    await expect(respond(interaction(() => Promise.reject(new Error('boom'))))).rejects.toThrow(
      'boom',
    );
  });
});
