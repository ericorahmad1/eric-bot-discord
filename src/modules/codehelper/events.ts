import { defineEvent } from '#core';
import { suggest } from './suggest.js';

// A deleted watched channel stays in the list on purpose: removing the last
// one would turn an empty list, which means "every channel".
const messageCreated = defineEvent('messageCreate', (ctx, message) => suggest(ctx, message));

export const events = [messageCreated];
