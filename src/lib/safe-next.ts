/**
 * The page to open after sign-in, taken from the address and therefore from anybody. Only a path inside
 * the app comes out; anything else becomes the home page. It is read with the parser browsers use, because
 * they drop tabs and line breaks and treat `\` as `/`: `/<tab>/evil.example` leaves the site.
 */
export function safeNext(value: string | null | undefined): string {
  if (!value?.startsWith('/')) return '/';
  try {
    const base = 'http://app.invalid';
    const url = new URL(value, base);
    const path = url.pathname + url.search + url.hash;
    return url.origin === base && !path.startsWith('//') ? path : '/';
  } catch {
    return '/';
  }
}
