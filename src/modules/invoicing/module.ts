import { IconCash, IconFileInvoice } from '@tabler/icons-react';
import type { ModuleManifest } from '@/core/permissions/types';

export default {
  key: 'invoicing',
  requires: ['customers', 'catalog'],
  routes: ['(app)/invoices', '(app)/payments', 'api/webhooks/payments', 'pay', 'dev/pay'],
  permissions: [
    { key: 'invoices.read' },
    { key: 'invoices.write', requires: ['invoices.read', 'customers.read', 'products.read'] },
    { key: 'invoices.issue', requires: ['invoices.write'] },
    { key: 'invoices.credit', requires: ['invoices.issue'] },
    { key: 'payments.record', requires: ['invoices.read'] },
    { key: 'payments.void', requires: ['payments.record'] }
  ],
  nav: [
    { href: '/invoices', label: 'invoicing.nav', icon: IconFileInvoice, permission: 'invoices.read', group: 'finance' },
    { href: '/payments', label: 'invoicing.paymentsNav', icon: IconCash, permission: 'invoices.read', group: 'finance' }
  ]
} satisfies ModuleManifest;
