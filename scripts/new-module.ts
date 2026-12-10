/**
 * Scaffolds a module from templates/module (SPEC §18.3).
 *
 *   pnpm new:module <name> [--description "What it does"]
 */
import { existsSync, mkdirSync, readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { dirname, join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const templateDir = join(root, 'templates', 'module');

function fail(message: string): never {
  console.error(`✖ ${message}`);
  process.exit(1);
}

const args = process.argv.slice(2);
const name = args.find((arg) => !arg.startsWith('--'));
const descriptionIndex = args.indexOf('--description');
const description =
  descriptionIndex >= 0 ? (args[descriptionIndex + 1] ?? '') : 'TODO: describe this module';

if (!name) fail('Usage: pnpm new:module <name> [--description "..."]');
if (!/^[a-z][a-z0-9-]{1,31}$/.test(name))
  fail('Name must be lowercase letters, digits or dashes (2-32 chars), e.g. "reminders".');

const target = join(root, 'src', 'modules', name);
if (existsSync(target)) fail(`src/modules/${name} already exists.`);

const pascal = name
  .split('-')
  .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
  .join('');
const snake = name.replaceAll('-', '_');

const replace = (text: string) =>
  text
    .replaceAll('__module_snake__', snake)
    .replaceAll('__Module__', pascal)
    .replaceAll('__module__', name)
    .replaceAll('__description__', description.replaceAll("'", "\\'"));

function copy(from: string, to: string): void {
  for (const entry of readdirSync(from)) {
    const source = join(from, entry);
    const destination = join(to, replace(entry));
    if (statSync(source).isDirectory()) {
      copy(source, destination);
    } else {
      mkdirSync(dirname(destination), { recursive: true });
      writeFileSync(destination, replace(readFileSync(source, 'utf8')));
    }
  }
}

copy(templateDir, target);

console.log(`✔ Created ${relative(root, target)}`);
console.log(`
Next steps:
  1. Register it in src/index.ts:
       import ${pascal.charAt(0).toLowerCase() + pascal.slice(1)} from './modules/${name}/index.js';
     and add it to the modules list.
  2. Replace the example command, service and migration with the real feature.
  3. Fill in src/modules/${name}/README.md.
  4. pnpm check   (if this module is shared, bump shared.lock: pnpm shared:bump minor)
  5. pnpm dev and try it in the test server.
`);
