/** The auth library writes `::` when no proxy reported an address. */
export const knownAddress = (address: string | null | undefined) => (address && !/^[0:]+$/.test(address) ? address : null);

/** "Chrome, Windows". Enough to recognise a device; null when the browser hides itself. */
export function deviceName(userAgent: string | null): string | null {
  if (!userAgent) return null;
  const first = (names: [RegExp, string][]) => names.find(([pattern]) => pattern.test(userAgent))?.[1];
  const browser = first([
    [/Edg\//, 'Edge'],
    [/OPR\//, 'Opera'],
    [/SamsungBrowser/, 'Samsung Internet'],
    [/Firefox\/|FxiOS/, 'Firefox'],
    [/Chrome\/|CriOS/, 'Chrome'],
    [/Safari\//, 'Safari']
  ]);
  const system = first([
    [/iPhone/, 'iPhone'],
    [/iPad/, 'iPad'],
    [/Android/, 'Android'],
    [/Windows/, 'Windows'],
    [/Mac OS X/, 'macOS'],
    [/Linux/, 'Linux']
  ]);
  return [browser, system].filter(Boolean).join(', ') || null;
}
