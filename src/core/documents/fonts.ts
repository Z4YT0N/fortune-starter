import 'server-only';
import { readFile } from 'node:fs/promises';
import path from 'node:path';

const FILES = [
  ['400', 'plex-arabic-400.woff2', 'plex-latin-400.woff2'],
  ['600', 'plex-arabic-600.woff2', 'plex-latin-600.woff2']
] as const;

let embedded: Promise<string> | undefined;

/**
 * Font rules for documents. In a PDF the fonts are inside the page, because the renderer has no network;
 * a server without Arabic fonts would otherwise print empty boxes.
 */
export function documentFonts(inline: boolean): Promise<string> {
  const face = (family: string, weight: string, url: string) => `@font-face{font-family:'${family}';font-weight:${weight};src:url(${url}) format('woff2')}`;
  if (!inline) {
    return Promise.resolve(
      FILES.map(([weight, arabic, latin]) => face('Doc Arabic', weight, `/fonts/${arabic}`) + face('Doc Latin', weight, `/fonts/${latin}`)).join('')
    );
  }
  embedded ??= Promise.all(
    FILES.map(async ([weight, ...files]) => {
      const [arabic, latin] = await Promise.all(
        files.map(async (file) => `data:font/woff2;base64,${(await readFile(path.join(process.cwd(), 'public', 'fonts', file))).toString('base64')}`)
      );
      return face('Doc Arabic', weight, arabic) + face('Doc Latin', weight, latin);
    })
  ).then((rules) => rules.join(''));
  return embedded;
}
