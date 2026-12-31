/**
 * Runs after `next build`. Turns `.next/standalone` into a folder that runs by itself on a server with
 * Node and nothing else: static files, migrations, and the two command-line tools as single files.
 *
 *   node server.js               the app
 *   node tools/migrate.mjs       apply migrations and create the app's database login
 *   node tools/create-admin.mjs  the first owner
 *
 * Vercel builds without a standalone folder; then there is nothing to do.
 */
import { build, type Plugin } from 'esbuild';
import { cpSync, existsSync, readdirSync, rmSync } from 'node:fs';
import path from 'node:path';

const release = '.next/standalone';

/**
 * The tools share code with the app, and some of it imports `next/server` and the like. The release holds only the parts
 * of Next.js the server needs, not these, so a tool that asked for one would not even start. They get an empty module:
 * nothing a tool calls uses it.
 */
const withoutNext: Plugin = {
  name: 'without-next',
  setup({ onResolve, onLoad }) {
    onResolve({ filter: /^next\// }, ({ path: name }) => ({ path: name, namespace: 'without-next' }));
    onLoad({ filter: /.*/, namespace: 'without-next' }, () => ({ contents: 'module.exports = {};', loader: 'js' }));
  }
};

if (existsSync(path.join(release, 'server.js'))) {
  // Next.js copies .env files into this folder. The secrets of the machine that builds must not travel with
  // the release: a server gets its own from its own environment.
  for (const name of readdirSync(release)) if (name.startsWith('.env')) rmSync(path.join(release, name));
  // Messages and payment pages written by the local drivers in an earlier test run.
  rmSync(path.join(release, '.data'), { recursive: true, force: true });
  // File tracing copies a few source files it cannot use.
  rmSync(path.join(release, 'src'), { recursive: true, force: true });
  cpSync('public', path.join(release, 'public'), { recursive: true });
  cpSync('.next/static', path.join(release, '.next/static'), { recursive: true });
  cpSync('drizzle', path.join(release, 'drizzle'), { recursive: true });
  await build({
    entryPoints: { migrate: 'scripts/migrate.ts', 'create-admin': 'scripts/create-admin.ts' },
    outdir: path.join(release, 'tools'),
    outExtension: { '.js': '.mjs' },
    bundle: true,
    platform: 'node',
    target: 'node24',
    format: 'esm',
    // `server-only` and the message types belong to the Next.js build.
    alias: { '@': path.resolve('src'), 'server-only': path.resolve('tests/empty.ts') },
    external: ['pg-native'],
    plugins: [withoutNext],
    // CommonJS packages inside the bundle still call `require`.
    banner: { js: "import { createRequire as __createRequire } from 'node:module'; const require = __createRequire(import.meta.url);" },
    logLevel: 'warning'
  });
  console.log(`Release folder: ${release}`);
}
