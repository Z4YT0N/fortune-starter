import 'server-only';
import { existsSync } from 'node:fs';
import puppeteer, { type Browser } from 'puppeteer-core';
import { env } from '@/config/env';
import { log } from '../log';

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

async function launch(): Promise<Browser> {
  const found = env().CHROME_PATH ?? PLACES.find((place) => existsSync(/* turbopackIgnore: true */ place));
  if (!found) throw new Error('No Chrome, Chromium or Edge was found for PDF files. Install Chromium or set CHROME_PATH.');
  return puppeteer.launch({
    executablePath: found,
    headless: true,
    // Containers have a small /dev/shm. The sandbox needs privileges a container does not have; the page
    // is our own markup, runs no scripts and has no network.
    args: ['--disable-dev-shm-usage', ...(process.platform === 'linux' ? ['--no-sandbox'] : [])]
  });
}

let browser: Promise<Browser> | undefined;
let idle: NodeJS.Timeout | undefined;
let queue: Promise<unknown> = Promise.resolve();
const IDLE_MS = 60_000;

/** One browser, one document at a time, closed after a quiet minute: a small server has little memory. */
export function htmlToPdf(html: string): Promise<Uint8Array> {
  const result = queue.then(() => print(html));
  queue = result.catch(() => {});
  return result;
}

async function print(html: string): Promise<Uint8Array> {
  clearTimeout(idle);
  browser ??= launch();
  let page;
  try {
    const current = await browser;
    page = await current.newPage();
    await page.setJavaScriptEnabled(false);
    await page.setRequestInterception(true);
    page.on('request', (request) => (request.url().startsWith('data:') || request.url() === 'about:blank' ? request.continue() : request.abort()));
    await page.setContent(html, { waitUntil: 'load', timeout: 20_000 });
    return await page.pdf({ format: 'A4', printBackground: true, preferCSSPageSize: true, timeout: 30_000 });
  } catch (error) {
    // A browser that failed once is not trusted again.
    void browser?.then((current) => current.close()).catch(() => {});
    browser = undefined;
    throw error;
  } finally {
    await page?.close().catch((err) => log.warn({ err }, 'could not close a PDF page'));
    idle = setTimeout(() => {
      void browser?.then((current) => current.close()).catch(() => {});
      browser = undefined;
    }, IDLE_MS);
    idle.unref();
  }
}
