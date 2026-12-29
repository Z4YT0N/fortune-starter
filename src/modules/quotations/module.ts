import { IconFileDescription } from '@tabler/icons-react';
import type { ModuleManifest } from '@/core/permissions/types';

export default {
  key: 'quotations',
  requires: ['customers', 'catalog', 'invoicing'],
  routes: ['(app)/quotations'],
  permissions: [
    { key: 'quotations.read' },
    { key: 'quotations.write', requires: ['quotations.read', 'customers.read', 'products.read'] },
    { key: 'quotations.convert', requires: ['quotations.write', 'invoices.write'] }
  ],
  nav: [{ href: '/quotations', label: 'quotations.nav', icon: IconFileDescription, permission: 'quotations.read', group: 'sales' }]
} satisfies ModuleManifest;
