/**
 * Rebuilds `drizzle/` from scratch: prelude, generated tables and policies, then the hand-written guards.
 * Only for a project whose database has never been deployed. After that, use `pnpm db:generate`.
 */
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import path from 'node:path';

const root = path.resolve(import.meta.dirname, '..');
const out = path.join(root, 'drizzle');
const read = (file: string) => readFileSync(path.join(root, file), 'utf8').trimEnd();

function generate(name: string, sql?: string) {
  const args = ['node_modules/drizzle-kit/bin.cjs', 'generate', '--name', name, ...(sql ? ['--custom'] : [])];
  execFileSync(process.execPath, args, { cwd: root, stdio: ['ignore', 'ignore', 'inherit'] });
  const file = readdirSync(out).find((entry) => entry.endsWith(`_${name}.sql`));
  if (!file) throw new Error(`drizzle-kit did not write the "${name}" migration`);
  if (sql) writeFileSync(path.join(out, file), `${sql}\n`);
}

export function writeBaseline() {
  const modules = [...read('src/modules/schema.ts').matchAll(/from '\.\/([\w-]+)\/schema'/g)].map((m) => m[1]);
  const guards = ['src/core/db/guards.sql', 'src/core/documents/guards.sql', ...modules.map((m) => `src/modules/${m}/guards.sql`)]
    .filter((file) => existsSync(path.join(root, file)))
    // The shared arithmetic reads the invoice tables, so it goes only where invoices exist.
    .filter((file) => file !== 'src/core/documents/guards.sql' || modules.includes('invoicing'));

  rmSync(out, { recursive: true, force: true });
  generate('prelude', read('src/core/db/prelude.sql'));
  generate('schema');
  // Postgres lets everybody execute a new function. Only the grants written next to each one remain.
  const lockFunctions = 'revoke execute on all functions in schema app from public;';
  generate('guards', [...guards.map((file) => `-- ${file}\n${read(file)}`), lockFunctions].join('\n--> statement-breakpoint\n\n'));
  console.log(`Baseline written for modules: ${modules.join(', ')}`);
}

if (process.argv[1] === import.meta.filename) writeBaseline();
