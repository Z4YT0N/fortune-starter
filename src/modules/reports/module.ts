import { IconChartBar } from '@tabler/icons-react';
import type { ModuleManifest } from '@/core/permissions/types';

export default {
  key: 'reports',
  requires: ['invoicing'],
  routes: ['(app)/reports', 'api/reports'],
  permissions: [{ key: 'reports.read', requires: ['invoices.read'] }],
  nav: [{ href: '/reports', label: 'reports.nav', icon: IconChartBar, permission: 'reports.read', group: 'finance' }]
} satisfies ModuleManifest;
