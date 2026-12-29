/**
 * `pnpm check:guide`: does docs/guides/new-entity.md still work? Puts its files into a copy of the project,
 * registers the module, makes the migration, and runs the type check, the lint and the tests there.
 *   pnpm check:guide --keep    leaves the copy, to look at the screens
 */
import { execFileSync } from 'node:child_process';
import { cpSync, existsSync, mkdirSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';

const root = path.resolve(import.meta.dirname, '..');
// Outside the project: the lint and format programs skip what the project's .gitignore names.
const copy = path.join(tmpdir(), 'kit-guide');
const at = (file: string) => path.join(copy, file);

rmSync(copy, { recursive: true, force: true });
mkdirSync(copy, { recursive: true });
const tracked = execFileSync('git', ['ls-files', '--cached', '--others', '--exclude-standard', '-z'], { cwd: root, encoding: 'utf8' })
  .split('\0')
  .filter(Boolean);
for (const file of tracked) if (existsSync(path.join(root, file))) cpSync(path.join(root, file), at(file));
symlinkSync(path.join(root, 'node_modules'), at('node_modules'), 'junction');

type Json = { [key: string]: Json | string };
const merge = (into: Json, from: Json) => {
  for (const [key, value] of Object.entries(from)) {
    if (typeof value === 'object' && typeof into[key] === 'object') merge(into[key], value);
    else into[key] = value;
  }
};
const guide = readFileSync(path.join(root, 'docs/guides/new-entity.md'), 'utf8').replaceAll('\r\n', '\n');
let files = 0;
for (const [, mode, file, content] of guide.matchAll(/^```\w+ (file|merge)=(.+)\n([\s\S]*?)^```$/gm)) {
  files += 1;
  if (mode === 'file') {
    mkdirSync(path.dirname(at(file)), { recursive: true });
    writeFileSync(at(file), content);
  } else {
    const messages = JSON.parse(readFileSync(at(file), 'utf8')) as Json;
    merge(messages, JSON.parse(content) as Json);
    writeFileSync(at(file), `${JSON.stringify(messages, null, 2)}\n`);
  }
}
if (files < 12) throw new Error(`Only ${files} code blocks were found in the guide.`);

// Step 10, by hand in the guide.
const edit = (file: string, ...pairs: [RegExp, string][]) => {
  let text = readFileSync(at(file), 'utf8');
  for (const [find, replacement] of pairs) {
    if (!find.test(text)) throw new Error(`${file} does not contain ${find}`);
    text = text.replace(find, replacement);
  }
  writeFileSync(at(file), text);
};
for (const [file, part] of [
  ['index', 'module'],
  ['server', 'server']
]) {
  edit(`src/modules/${file}.ts`, [/(import type .*\n)/, `$1import suppliers from './suppliers/${part}';\n`], [/(= \[)([^\]]*\];)/, '$1suppliers, $2']);
}
writeFileSync(at('src/modules/schema.ts'), `${readFileSync(at('src/modules/schema.ts'), 'utf8')}export * from './suppliers/schema';\n`);
edit(
  'src/modules/messages.ts',
  [/(import type .*\n)/, `$1import type suppliers from './suppliers/messages/ar.json';\n`],
  [/(export type ModuleMessages = \{\n)/, '$1  suppliers: typeof suppliers;\n'],
  [/(const loaders: .* = \{\n)/, '$1  suppliers: (locale) => import(`./suppliers/messages/${locale}.json`),\n']
);

const run = (label: string, args: string[]) => {
  console.log(`\n${label}`);
  execFileSync(process.execPath, args, { cwd: copy, stdio: 'inherit' });
};
run('Migration', ['node_modules/drizzle-kit/bin.cjs', 'generate', '--name', 'suppliers']);
run('Type check', ['node_modules/typescript/bin/tsc', '--noEmit']);
run('Lint', ['node_modules/oxlint/bin/oxlint', '--deny-warnings', 'src']);
run('Format', ['node_modules/oxfmt/bin/oxfmt', '--check', 'src/modules/suppliers', 'src/app/(app)/suppliers']);
run('Tests', ['node_modules/vitest/vitest.mjs', 'run', '--project', 'unit', '--project', 'integration']);
if (process.argv.includes('--keep')) console.log(`The copy is in ${copy}`);
else rmSync(copy, { recursive: true, force: true });
console.log('\nThe guide works.');
