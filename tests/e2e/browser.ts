import { createHmac } from 'node:crypto';
import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import puppeteer, { Locator, type Browser, type Page } from 'puppeteer-core';
import { browserPath } from '@/core/documents/browser-path';
import { APP_URL, PASSWORD, RELEASE } from './global-setup';

export { APP_URL, PASSWORD };

export const launch = () =>
  puppeteer.launch({ executablePath: browserPath(process.env.CHROME_PATH), headless: true, args: process.platform === 'linux' ? ['--no-sandbox'] : [] });

/** One person at one computer: own cookies, own page, and a list of everything that went wrong in it. */
export async function person(browser: Browser, options: { width?: number; height?: number; locale?: 'ar' | 'en' } = {}) {
  const context = await browser.createBrowserContext();
  const page = await context.newPage();
  page.setDefaultTimeout(20_000);
  await page.setViewport({ width: options.width ?? 1360, height: options.height ?? 900 });
  await context.setCookie({ name: 'locale', value: options.locale ?? 'ar', domain: 'localhost', path: '/' });
  const problems: string[] = [];
  page.on('console', (message) => message.type() === 'error' && problems.push(`${page.url()}: ${message.text()}`));
  page.on('pageerror', (error) => problems.push(`${page.url()}: ${String(error)}`));
  return { page, problems, ...helpers(page), close: () => context.close() };
}
export type Person = Awaited<ReturnType<typeof person>>;

type Step = (...args: unknown[]) => Promise<unknown>;

/** A step that fails says which one it was and leaves a picture in .data/e2e. */
const explained =
  (page: Page, name: string, step: Step): Step =>
  async (...args) => {
    try {
      return await step(...args);
    } catch (error) {
      const picture = path.resolve('.data/e2e', `${name}-${Date.now()}.png`);
      await page.screenshot({ path: picture as `${string}.png` }).catch(() => {});
      throw new Error(`${name}(${args.map(String).join(', ')}) failed at ${page.url()}. Picture: ${picture}`, { cause: error });
    }
  };

function helpers(page: Page) {
  const open = async (address: string) => {
    const response = await page.goto(address.startsWith('http') ? address : APP_URL + address, { waitUntil: 'networkidle2' });
    return response!.status();
  };
  /** Types into a field found by its label, the way a person finds it. */
  const fill = async (label: string, value: string) => {
    const field = await Locator.race(['textbox', 'combobox'].map((role) => page.locator(`::-p-aria([name="${label}"][role="${role}"])`))).waitHandle();
    await field.focus();
    await page.keyboard.down('Control');
    await page.keyboard.press('KeyA');
    await page.keyboard.up('Control');
    await field.type(value);
  };
  const press = (name: string, role = 'button') => page.locator(`::-p-aria([name="${name}"][role="${role}"])`).click();
  const see = (text: string) => page.locator(`::-p-text(${text})`).wait();
  const choose = async (label: string, option: string) => {
    await press(label, 'combobox');
    await press(option, 'option');
  };
  const signIn = async (email: string, password = PASSWORD) => {
    await open('/sign-in');
    await fill('البريد الإلكتروني', email);
    await fill('كلمة المرور', password);
    await press('تسجيل الدخول');
  };
  const at = (pattern: string | RegExp) =>
    page.waitForFunction((source: string) => new RegExp(source).test(location.pathname), {}, typeof pattern === 'string' ? `^${pattern}$` : pattern.source);
  const text = () => page.evaluate(() => document.body.innerText);
  return Object.fromEntries(
    Object.entries({ open, fill, press, see, choose, signIn, at, text }).map(([name, step]) => [name, explained(page, name, step as Step)])
  ) as {
    open: typeof open;
    fill: typeof fill;
    press: typeof press;
    see: typeof see;
    choose: typeof choose;
    signIn: typeof signIn;
    at: typeof at;
    text: typeof text;
  };
}

type Message = { sentAt: string; to: string; subject?: string; text: string; attachments?: { filename: string; size: number }[] };

/** The newest message to somebody, from the folder the local drivers write to. */
export async function lastMessage(to: string, after = 0): Promise<Message> {
  const folder = path.join(RELEASE, '.data', 'outbox');
  for (let attempt = 0; attempt < 60; attempt++) {
    let names: string[] = [];
    try {
      names = readdirSync(folder);
    } catch {
      // Nothing was sent yet.
    }
    const messages = names.map((name) => JSON.parse(readFileSync(path.join(folder, name), 'utf8')) as Message);
    const found = messages.filter((message) => message.to === to && Date.parse(message.sentAt) > after).toSorted((a, b) => b.sentAt.localeCompare(a.sentAt))[0];
    if (found) return found;
    await new Promise((resolve) => setTimeout(resolve, 250));
  }
  throw new Error(`No message to ${to}`);
}
export const linkIn = (message: Message) => message.text.match(/https?:\/\/\S+/)![0];

/** What an authenticator app shows for this secret now. */
export function appCode(secret: string) {
  const bits = [...secret.replace(/=+$/, '')].map((letter) => 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567'.indexOf(letter).toString(2).padStart(5, '0')).join('');
  const key = Buffer.from(bits.match(/.{8}/g)!.map((byte) => Number.parseInt(byte, 2)));
  const time = Buffer.alloc(8);
  time.writeBigUInt64BE(BigInt(Math.floor(Date.now() / 30_000)));
  const hash = createHmac('sha1', key).update(time).digest();
  const offset = hash[19] & 15;
  return String((hash.readUInt32BE(offset) & 0x7fffffff) % 1_000_000).padStart(6, '0');
}
