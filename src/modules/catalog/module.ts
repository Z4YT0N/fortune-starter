import { IconPackage } from '@tabler/icons-react';
import type { ModuleManifest } from '@/core/permissions/types';

export default {
  key: 'catalog',
  routes: ['(app)/products', 'api/pickers/products'],
  permissions: [{ key: 'products.read' }, { key: 'products.write', requires: ['products.read'] }],
  nav: [{ href: '/products', label: 'catalog.nav', icon: IconPackage, permission: 'products.read', group: 'sales' }]
} satisfies ModuleManifest;
