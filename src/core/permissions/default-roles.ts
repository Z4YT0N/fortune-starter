import { permissionKeys, withRequirements } from './catalogue';

/**
 * Roles a new organisation starts with, next to the owner. They are ordinary roles: the client renames,
 * edits or deletes them. `invoices.*` means every permission of that area.
 */
const templates = [
  {
    name: 'مدير',
    nameEn: 'Manager',
    grants: ['customers.*', 'products.*', 'quotations.*', 'invoices.*', 'payments.*', 'reports.*', 'members.*', 'audit.read']
  },
  {
    name: 'محاسب',
    nameEn: 'Accountant',
    grants: ['customers.*', 'products.read', 'quotations.read', 'invoices.*', 'payments.*', 'reports.*']
  },
  {
    name: 'مبيعات',
    nameEn: 'Sales',
    grants: ['customers.*', 'products.read', 'quotations.*', 'invoices.read', 'invoices.write']
  },
  { name: 'اطلاع فقط', nameEn: 'Read only', grants: ['customers.read', 'products.read', 'quotations.read', 'invoices.read'] }
];

export const defaultRoles = templates.map(({ grants, ...role }) => ({
  ...role,
  permissions: withRequirements(
    permissionKeys.filter((key) => grants.some((grant) => (grant.endsWith('.*') ? key.startsWith(grant.slice(0, -1)) : key === grant)))
  )
}));
