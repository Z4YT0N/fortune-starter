import 'server-only';
import type { ModuleServer } from './types';
import customers from './customers/server';
import catalog from './catalog/server';
import quotations from './quotations/server';
import invoicing from './invoicing/server';
import reports from './reports/server';

/** Server side of the installed modules, in the same order as `index.ts`. */
export const moduleServers: ModuleServer[] = [
  customers,
  catalog,
  quotations,
  invoicing,
  reports,
];
