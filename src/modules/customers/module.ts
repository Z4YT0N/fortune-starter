import { IconUsers } from '@tabler/icons-react';
import type { ModuleManifest } from '@/core/permissions/types';

export default {
  key: 'customers',
  routes: ['(app)/customers', 'api/pickers/customers'],
  permissions: [{ key: 'customers.read' }, { key: 'customers.write', requires: ['customers.read'] }],
  nav: [{ href: '/customers', label: 'customers.nav', icon: IconUsers, permission: 'customers.read', group: 'sales' }]
} satisfies ModuleManifest;
