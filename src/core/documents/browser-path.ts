import { existsSync } from 'node:fs';

const PLACES = [
  '/usr/bin/chromium',
  '/usr/bin/chromium-browser',
  '/usr/bin/google-chrome-stable',
  '/usr/bin/google-chrome',
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
  'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe',
  'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe'
];

/** The browser that makes PDF files, and the one the browser tests drive. */
export function browserPath(chosen: string | undefined): string {
  const found = chosen ?? PLACES.find((place) => existsSync(/* turbopackIgnore: true */ place));
  if (!found) throw new Error('No Chrome, Chromium or Edge was found. Install Chromium or set CHROME_PATH.');
  return found;
}
