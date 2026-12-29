/**
 * Turns this copy of the kit into a client's project.
 *
 *   pnpm kit init                 applies project.json: names, colours, logo, languages, modules
 *   pnpm kit remove <module>      takes one module out later
 *
 * Both only edit files. Look at the result with `git diff` before you commit it.
 */
import { copyFileSync, existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import path from 'node:path';
import { z } from 'zod';
import { writeBaseline } from './db-baseline.ts';

const root = path.resolve(import.meta.dirname, '..');
const at = (file: string) => path.join(root, file);
const read = (file: string) => readFileSync(at(file), 'utf8');
const write = (file: string, text: string) => writeFileSync(at(file), text);

/** Replaces exactly one place. A file that no longer looks as expected is an error, not a silent skip. */
function edit(file: string, find: RegExp, replacement: string) {
  const text = read(file);
  if (!find.test(text)) throw new Error(`${file} does not contain ${find}. It was changed by hand; edit it yourself.`);
  write(
    file,
    text.replace(find, () => replacement)
  );
}
const quoted = (value: string) => `'${value.replaceAll('\\', '\\\\').replaceAll("'", "\\'")}'`;
const stop = (message: string): never => {
  console.error(message);
  process.exit(1);
};

// --- Colour ---------------------------------------------------------------------------------------------

/** WCAG 2 contrast of two #rrggbb colours: 1 for equal, 21 for black on white. */
export function contrast(a: string, b: string) {
  const light = (hex: string) => {
    const [r, g, blue] = [1, 3, 5].map((start) => {
      const value = Number.parseInt(hex.slice(start, start + 2), 16) / 255;
      return value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
    });
    return 0.2126 * r + 0.7152 * g + 0.0722 * blue;
  };
  const [high, low] = [light(a), light(b)].toSorted((x, y) => y - x);
  return (high + 0.05) / (low + 0.05);
}

/** Text on the brand colour: white when it can be read, near-black otherwise. */
export const textOn = (color: string) => (contrast(color, '#ffffff') >= 4.5 ? '#ffffff' : '#101417');

const symbol = (background: string, ink: string) =>
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32"><rect width="32" height="32" rx="6" fill="${background}"/><path d="M8 9h16v3.5H8zM8 15h11v3.5H8zM8 21h16v3.5H8z" fill="${ink}"/></svg>\n`;

function writeBrand(color: string, logo: string | null) {
  const onColor = textOn(color);
  edit('src/styles/brand.css', /--brand: #[0-9a-f]{6};/i, `--brand: ${color};`);
  edit('src/styles/brand.css', /--on-brand: #[0-9a-f]{6};/i, `--on-brand: ${onColor};`);
  edit('src/config/brand.ts', /color: '#[0-9a-f]{6}'/i, `color: '${color}'`);
  edit('src/config/brand.ts', /onColor: '#[0-9a-f]{6}'/i, `onColor: '${onColor}'`);
  mkdirSync(at('public/brand'), { recursive: true });
  if (logo) {
    const extension = path.extname(logo).toLowerCase();
    copyFileSync(path.resolve(root, logo), at(`public/brand/logo${extension}`));
    edit('src/config/brand.ts', /logo: '[^']+'/, `logo: '/brand/logo${extension}'`);
    edit('src/config/brand.ts', /mark: '[^']+'/, `mark: '/brand/logo${extension}'`);
  } else {
    write('public/brand/logo.svg', symbol(color, onColor));
    write('public/brand/mark.svg', symbol(onColor, color));
    edit('src/config/brand.ts', /logo: '[^']+'/, `logo: '/brand/logo.svg'`);
    edit('src/config/brand.ts', /mark: '[^']+'/, `mark: '/brand/mark.svg'`);
  }
}

// --- Modules --------------------------------------------------------------------------------------------

type Manifest = { key: string; requires: string[]; routes: string[] };

/** What the kit itself brings. A module that the project added is never removed without being named. */
const SHIPPED = ['customers', 'catalog', 'quotations', 'invoicing', 'reports'];

const installed = () => [...read('src/modules/index.ts').matchAll(/from '\.\/([\w-]+)\/module'/g)].map((match) => match[1]);

/** Read as text, because the real file imports icons and types that only the app can load. */
function manifest(key: string): Manifest {
  const text = read(`src/modules/${key}/module.ts`);
  const list = (name: string) => [...(text.match(new RegExp(`\\n  ${name}: \\[([^\\]]*)\\]`))?.[1] ?? '').matchAll(/'([^']+)'/g)].map((match) => match[1]);
  return { key, requires: list('requires'), routes: list('routes') };
}

/** The kit starts with three migrations. More of them mean that a database may already exist somewhere. */
const deployed = () => readdirSync(at('drizzle')).filter((file) => file.endsWith('.sql')).length > 3;

function deleteModule({ key, routes }: Manifest) {
  // The functions its guards.sql created outlive the tables; a deployed database has to drop them.
  const guards = `src/modules/${key}/guards.sql`;
  const functions = existsSync(at(guards)) ? [...read(guards).matchAll(/create function (app\.\w+)\(/g)].map((match) => match[1]) : [];
  for (const folder of [`src/modules/${key}`, ...routes.map((route) => `src/app/${route}`)]) rmSync(at(folder), { recursive: true, force: true });

  for (const file of ['index', 'server', 'schema', 'messages'].map((name) => `src/modules/${name}.ts`)) {
    const text = read(file)
      .replace(new RegExp(`^.*['\`]\\./${key}/.*\\n`, 'gm'), '')
      .replace(new RegExp(`^  ${key}: typeof ${key};\\n`, 'm'), '')
      // The name in the list of modules, with its comma.
      .replace(
        /(= \[)([^\]]*)(\];)/,
        (_, start, names: string, end) =>
          start +
          names
            .split(',')
            .filter((name) => name.trim() !== key)
            .join(',')
            .trimStart() +
          end
      );
    // A file without a single export is not a module any more.
    write(file, /^export /m.test(text) ? text : `${text.trimEnd()}\nexport {};\n`);
  }
  return functions;
}

function removeModules(keys: string[]) {
  const all = installed();
  for (const key of keys) if (!all.includes(key)) stop(`There is no module "${key}". Installed: ${all.join(', ')}.`);
  for (const key of all.filter((other) => !keys.includes(other))) {
    const needed = manifest(key).requires.filter((other) => keys.includes(other));
    if (needed.length) stop(`"${key}" needs ${needed.join(', ')}. Remove "${key}" too, or keep ${needed.join(', ')}.`);
  }
  if (!keys.length) return;

  const functions = keys.map((key) => manifest(key)).flatMap(deleteModule);
  if (deployed()) {
    // A database exists: the change becomes a migration that drops the tables, for a person to read first.
    const name = `remove_${keys.join('_')}`;
    execFileSync(process.execPath, ['node_modules/drizzle-kit/bin.cjs', 'generate', '--name', name], { cwd: root, stdio: ['ignore', 'ignore', 'inherit'] });
    const file = readdirSync(at('drizzle')).find((entry) => entry.endsWith(`_${name}.sql`))!;
    const drops = functions.map((fn) => `\n--> statement-breakpoint\ndrop function if exists ${fn} cascade;`).join('');
    write(`drizzle/${file}`, `${read(`drizzle/${file}`).trimEnd()}${drops}\n`);
    console.log(`Wrote drizzle/${file}. It DELETES THE DATA of ${keys.join(', ')}. Read it, and back up before you apply it.`);
  } else {
    writeBaseline();
  }
  // Next.js remembers the types of routes that are gone.
  rmSync(at('.next'), { recursive: true, force: true });
  console.log(`Removed: ${keys.join(', ')}.`);
}

// --- Commands -------------------------------------------------------------------------------------------

const project = z.strictObject({
  name: z.string().trim().min(1).max(60),
  nameEn: z.string().trim().min(1).max(60),
  slug: z.string().regex(/^[a-z][a-z0-9-]{1,39}$/, 'small letters, digits and hyphens, starting with a letter'),
  color: z
    .string()
    .regex(/^#[0-9a-f]{6}$/i, 'a colour such as #17505c')
    .transform((value) => value.toLowerCase()),
  logo: z
    .string()
    .refine((file) => /\.(svg|png|webp)$/i.test(file), 'an .svg, .png or .webp file')
    .refine((file) => existsSync(path.resolve(root, file)), 'this file does not exist')
    .nullable(),
  locales: z.array(z.enum(['ar', 'en'])).min(1),
  organisations: z.enum(['single', 'multi']),
  currency: z.string().regex(/^[A-Z]{3}$/, 'a code such as SAR'),
  timezone: z.string().refine((zone) => Intl.supportedValuesOf('timeZone').includes(zone), 'a name such as Asia/Riyadh'),
  country: z.string().regex(/^[A-Z]{2}$/, 'a code such as SA'),
  modules: z.array(z.string())
});

function init() {
  const parsed = project.safeParse(JSON.parse(read('project.json')));
  if (!parsed.success) return stop(`project.json is not valid:\n${z.prettifyError(parsed.error)}`);
  const { name, nameEn, slug, color, logo, locales, organisations, currency, timezone, country, modules } = parsed.data;
  const missing = modules.filter((key) => !installed().includes(key));
  if (missing.length) stop(`Not in this copy: ${missing.join(', ')}. Installed: ${installed().join(', ')}. A removed module comes back from git.`);

  removeModules(installed().filter((key) => SHIPPED.includes(key) && !modules.includes(key)));

  edit('src/config/app.ts', /(?<=appConfig: AppConfig = \{\n)  name: .*\n  nameEn: .*\n/, `  name: ${quoted(name)},\n  nameEn: ${quoted(nameEn)},\n`);
  edit('src/config/app.ts', /organisations: '(single|multi)',/, `organisations: '${organisations}',`);
  edit('src/config/app.ts', /locales: \[[^\]]*\],/, `locales: [${[...new Set(locales)].map(quoted).join(', ')}],`);
  edit('src/config/app.ts', /defaults: \{[^}]*\}/, `defaults: { currency: '${currency}', timezone: ${quoted(timezone)}, country: '${country}' }`);
  writeBrand(color, logo);

  const packageJson = JSON.parse(read('package.json')) as { name: string };
  const before = packageJson.name.replaceAll('-', '_');
  const database = slug.replaceAll('-', '_');
  write('package.json', `${JSON.stringify({ ...packageJson, name: slug }, null, 2)}\n`);
  const example = read('.env.example');
  write(
    '.env.example',
    example
      .replaceAll('my_app', database)
      .replaceAll(before, database)
      .replace(/EMAIL_FROM=".*?"/, `EMAIL_FROM="${nameEn.replaceAll('"', '')} <no-reply@example.com>"`)
  );
  write('README.md', read('README.md').replace(/^# .*/, `# ${nameEn}`));

  const onWhite = contrast(color, '#ffffff');
  console.log(`\n${nameEn} is ready. Text on ${color} is ${textOn(color)}, contrast ${contrast(color, textOn(color)).toFixed(1)}.`);
  if (onWhite < 4.5) console.log(`${color} is light (contrast ${onWhite.toFixed(1)} on white), so links use a darker shade of it.`);
  console.log(`Modules: ${installed().join(', ') || 'none'}. Next: pnpm dev, and in a second terminal pnpm create-admin, or pnpm db:seed for demo data.\n`);
}

/** The edits above are made on text; this puts them in the project's format. */
const format = () =>
  execFileSync(process.execPath, ['node_modules/oxfmt/bin/oxfmt', '--write', 'src', 'project.json'], { cwd: root, stdio: ['ignore', 'ignore', 'inherit'] });

const [command, ...rest] = process.argv.slice(2);
if (import.meta.filename === path.resolve(process.argv[1] ?? '')) {
  if (command === 'init') init();
  else if (command === 'remove' && rest.length) removeModules(rest);
  else stop('Usage:\n  pnpm kit init                 apply project.json\n  pnpm kit remove <module>...   take modules out');
  format();
}
