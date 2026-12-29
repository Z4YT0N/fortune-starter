import 'server-only';
import { eq } from 'drizzle-orm';
import { localName } from '@/lib/text';
import type { ModuleServer } from '../types';
import { customersList } from './list';
import { findCustomers } from './queries';
import { customers } from './schema';

export default {
  lists: [customersList],
  search: [
    {
      group: 'customers.nav',
      permission: 'customers.read',
      find: async (tx, q, ctx) =>
        (await findCustomers(tx, q, 5)).map((row) => ({
          id: row.id,
          title: localName(row, ctx.locale),
          subtitle: row.phone ?? row.vatNumber,
          href: `/customers/${row.id}`
        }))
    }
  ],
  fileScopes: {
    customers: async (tx, id) => (await tx.select({ id: customers.id }).from(customers).where(eq(customers.id, id))).length > 0
  }
} satisfies ModuleServer;
