import type { ModuleManifest } from '@/core/permissions/types';
import customers from './customers/module';
import catalog from './catalog/module';
import quotations from './quotations/module';
import invoicing from './invoicing/module';
import reports from './reports/module';

/** Installed modules, in menu order. A module is one folder plus its line in each registry file here. */
export const modules: ModuleManifest[] = [
  customers,
  catalog,
  quotations,
  invoicing,
  reports,
];
