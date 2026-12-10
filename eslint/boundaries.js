// Import boundaries from SPEC §17.4, as a small local ESLint rule.
//
//   src/core          → may not import modules, src/index.ts or src/bot.config.ts
//   src/modules/<A>   → may import '#core' only (not core internals), never another module
//   src/index.ts      → may import a module only through its index.ts
//   '#core/testing'   → only from test files
import path from 'node:path';

const TEST_FILE = /(__tests__[\\/]|\.test\.ts$)/;

/** @param {string} file absolute path */
function classify(file, srcDir) {
  const rel = path.relative(srcDir, file).split(path.sep).join('/');
  if (rel.startsWith('..')) return { kind: 'outside' };
  if (rel.startsWith('core/')) return { kind: 'core' };
  const moduleMatch = /^modules\/([^/]+)(\/(.*))?$/.exec(rel);
  if (moduleMatch) return { kind: 'module', name: moduleMatch[1], inner: moduleMatch[3] ?? '' };
  if (rel === 'index.ts' || rel === 'index.js') return { kind: 'entry' };
  if (rel === 'bot.config.ts' || rel === 'bot.config.js') return { kind: 'bot-config' };
  return { kind: 'other' };
}

function resolveTarget(fromFile, specifier) {
  const resolved = path.resolve(path.dirname(fromFile), specifier);
  return resolved.replace(/\.js$/, '.ts');
}

/** @type {import('eslint').Rule.RuleModule} */
const rule = {
  meta: {
    type: 'problem',
    docs: { description: 'Enforce module boundaries (SPEC §17.4)' },
    schema: [],
    messages: {
      coreImportsFeature: 'src/core must not depend on modules or bot-specific files ({{target}}).',
      moduleImportsModule:
        'Module "{{from}}" must not import module "{{to}}". Use the event bus instead.',
      moduleImportsCoreInternals: "Import from '#core' instead of core internals ({{target}}).",
      moduleImportsBotConfig: 'Modules read bot settings through ctx.botConfig, not bot.config.ts.',
      entryImportsModuleInternals: 'Import modules through their index.ts only ({{target}}).',
      coreSelfImport: "Inside src/core use relative imports, not '#core'.",
      testingOutsideTests: "'#core/testing' is only for test files.",
    },
  },
  create(context) {
    const filename = context.filename;
    const srcDir = path.resolve(context.cwd, 'src');
    const from = classify(filename, srcDir);
    const isTest = TEST_FILE.test(filename);

    function check(node, specifier) {
      if (typeof specifier !== 'string') return;
      if (specifier === '#core/testing' && !isTest) {
        context.report({ node, messageId: 'testingOutsideTests' });
        return;
      }
      if (specifier.startsWith('#core')) {
        if (from.kind === 'core') context.report({ node, messageId: 'coreSelfImport' });
        return;
      }
      if (!specifier.startsWith('.')) return;
      const to = classify(resolveTarget(filename, specifier), srcDir);
      const target = specifier;

      if (
        from.kind === 'core' &&
        (to.kind === 'module' || to.kind === 'entry' || to.kind === 'bot-config')
      ) {
        context.report({ node, messageId: 'coreImportsFeature', data: { target } });
      }
      if (from.kind === 'module') {
        if (to.kind === 'module' && to.name !== from.name) {
          context.report({
            node,
            messageId: 'moduleImportsModule',
            data: { from: from.name, to: to.name },
          });
        } else if (to.kind === 'core') {
          context.report({ node, messageId: 'moduleImportsCoreInternals', data: { target } });
        } else if (to.kind === 'bot-config' || to.kind === 'entry') {
          context.report({ node, messageId: 'moduleImportsBotConfig' });
        }
      }
      if (from.kind === 'entry' && to.kind === 'module' && to.inner !== 'index.ts') {
        context.report({ node, messageId: 'entryImportsModuleInternals', data: { target } });
      }
    }

    return {
      ImportDeclaration: (node) => check(node.source, node.source.value),
      ExportNamedDeclaration: (node) => node.source && check(node.source, node.source.value),
      ExportAllDeclaration: (node) => check(node.source, node.source.value),
      ImportExpression: (node) =>
        node.source.type === 'Literal' && check(node.source, node.source.value),
    };
  },
};

export default { rules: { boundaries: rule } };
