import 'server-only';
import { and, desc, eq, isNull } from 'drizzle-orm';
import type { Tx } from '@/core/db/client';
import type { Party } from '@/core/documents/columns';
import { matches } from '@/core/lists/define-list';
import { customers } from './schema';

export type Customer = typeof customers.$inferSelect;

export async function customerById(tx: Tx, id: string): Promise<Customer | null> {
  const [row] = await tx.select().from(customers).where(eq(customers.id, id));
  return row ?? null;
}

export const findCustomers = (tx: Tx, q: string, limit = 8) =>
  tx
    .select({
      id: customers.id,
      name: customers.name,
      nameEn: customers.nameEn,
      type: customers.type,
      phone: customers.phone,
      vatNumber: customers.vatNumber
    })
    .from(customers)
    .where(and(isNull(customers.archivedAt), q ? matches(customers.searchText, q) : undefined))
    .orderBy(desc(customers.createdAt))
    .limit(limit);

/** The customer as it is written onto a document. Later edits do not reach documents already issued. */
export const partyOf = (customer: Customer): Party => ({
  name: customer.name,
  nameEn: customer.nameEn,
  vatNumber: customer.vatNumber,
  idScheme: customer.idScheme,
  idNumber: customer.idNumber,
  buildingNo: customer.buildingNo,
  street: customer.street,
  district: customer.district,
  city: customer.city,
  postalCode: customer.postalCode,
  country: customer.country,
  phone: customer.phone,
  email: customer.email
});
