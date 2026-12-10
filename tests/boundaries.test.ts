import { ESLint } from 'eslint';
import tseslint from 'typescript-eslint';
import { describe, expect, it } from 'vitest';
import local from '../eslint/boundaries.js';

const eslint = new ESLint({
  cwd: process.cwd(),
  overrideConfigFile: true,
  overrideConfig: [
    {
      files: ['**/*.ts'],
      languageOptions: { parser: tseslint.parser },
      plugins: { local },
      rules: { 'local/boundaries': 'error' },
    },
  ],
});

async function messages(filePath: string, code: string): Promise<string[]> {
  const [result] = await eslint.lintText(code, { filePath });
  return (result?.messages ?? []).map((message) => message.message);
}

describe('import boundaries (SPEC §17.4)', () => {
  it('blocks a module importing another module', async () => {
    const found = await messages(
      'src/modules/music/service.ts',
      "import { x } from '../audit/service.js';",
    );
    expect(found.join()).toMatch(/must not import module "audit"/);
  });

  it('blocks deep relative imports into core from a module', async () => {
    const found = await messages(
      'src/modules/music/commands/play.ts',
      "import { x } from '../../../core/commands/router.js';",
    );
    expect(found.join()).toMatch(/#core/);
  });

  it('blocks modules reading bot.config.ts directly', async () => {
    const found = await messages(
      'src/modules/music/service.ts',
      "import { botConfig } from '../../bot.config.js';",
    );
    expect(found).toHaveLength(1);
  });

  it('blocks core depending on features', async () => {
    const found = await messages(
      'src/core/bot/x.ts',
      "import m from '../../modules/music/index.js';",
    );
    expect(found.join()).toMatch(/src\/core must not depend/);
  });

  it('blocks the entry point reaching into module internals', async () => {
    const found = await messages(
      'src/index.ts',
      "import { svc } from './modules/music/service.js';",
    );
    expect(found).toHaveLength(1);
  });

  it('keeps #core/testing out of production code', async () => {
    expect(
      await messages(
        'src/modules/music/service.ts',
        "import { createTestDb } from '#core/testing';",
      ),
    ).toHaveLength(1);
    expect(
      await messages(
        'src/modules/music/__tests__/a.test.ts',
        "import { createTestDb } from '#core/testing';",
      ),
    ).toEqual([]);
  });

  it('allows the intended imports', async () => {
    expect(
      await messages(
        'src/modules/music/commands/play.ts',
        "import { defineCommand } from '#core';\nimport { svc } from '../service.js';",
      ),
    ).toEqual([]);
    expect(
      await messages(
        'src/index.ts',
        "import music from './modules/music/index.js';\nimport { runBot } from '#core';",
      ),
    ).toEqual([]);
    expect(
      await messages('src/core/bot/x.ts', "import { y } from '../commands/router.js';"),
    ).toEqual([]);
  });
});
