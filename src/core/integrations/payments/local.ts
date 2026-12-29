import 'server-only';
import { randomUUID } from 'node:crypto';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { z } from 'zod';
import { env } from '@/config/env';
import type { PaymentGateway, PaymentPageRequest } from './index';

type Page = PaymentPageRequest & { state: 'open' | 'paid' | 'closed' };
const file = (ref: string) => path.resolve(/* turbopackIgnore: true */ process.cwd(), '.data', 'payment-pages', `${z.uuid().parse(ref)}.json`);

/** A pretend payment page at /dev/pay/<ref>, for development and tests. No money moves. */
export const localPayments = (): PaymentGateway => ({
  name: 'local',
  async createPage(request) {
    const ref = randomUUID();
    await mkdir(path.dirname(file(ref)), { recursive: true });
    await writeFile(file(ref), JSON.stringify({ ...request, state: 'open' } satisfies Page));
    return { ref, url: `${env().APP_URL}/dev/pay/${ref}` };
  },
  async status(ref) {
    const page = await readLocalPage(ref);
    if (!page) return { state: 'closed', payments: [] };
    return { state: page.state, payments: page.state === 'paid' ? [{ id: ref, amount: page.amount, currency: page.currency }] : [] };
  },
  async cancelPage(ref) {
    const page = await readLocalPage(ref);
    if (page?.state === 'open') await writeFile(file(ref), JSON.stringify({ ...page, state: 'closed' }));
  }
});

export const readLocalPage = async (ref: string): Promise<Page | null> =>
  readFile(file(ref), 'utf8').then(
    (text) => JSON.parse(text) as Page,
    () => null
  );

export async function payLocalPage(ref: string) {
  const page = await readLocalPage(ref);
  if (!page || page.state !== 'open') return null;
  await writeFile(file(ref), JSON.stringify({ ...page, state: 'paid' }));
  return page;
}
