import type { Locale } from '@/config/app';
import type customers from './customers/messages/ar.json';
import type catalog from './catalog/messages/ar.json';
import type quotations from './quotations/messages/ar.json';
import type invoicing from './invoicing/messages/ar.json';
import type reports from './reports/messages/ar.json';

export type ModuleMessages = {
  customers: typeof customers;
  catalog: typeof catalog;
  quotations: typeof quotations;
  invoicing: typeof invoicing;
  reports: typeof reports;
};

type Load = (locale: Locale) => Promise<{ default: unknown }>;

const loaders: Record<keyof ModuleMessages, Load> = {
  customers: (locale) => import(`./customers/messages/${locale}.json`),
  catalog: (locale) => import(`./catalog/messages/${locale}.json`),
  quotations: (locale) => import(`./quotations/messages/${locale}.json`),
  invoicing: (locale) => import(`./invoicing/messages/${locale}.json`),
  reports: (locale) => import(`./reports/messages/${locale}.json`)
};

export async function moduleMessages(locale: Locale): Promise<ModuleMessages> {
  const entries = await Promise.all(Object.entries<Load>(loaders).map(async ([key, load]) => [key, (await load(locale)).default]));
  return Object.fromEntries(entries);
}
