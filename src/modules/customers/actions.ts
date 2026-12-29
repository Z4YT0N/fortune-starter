'use server';

import { and, eq, inArray, isNull, isNotNull } from 'drizzle-orm';
import { changesBetween } from '@/core/audit/audit';
import { defineAction } from '@/core/context/define-action';
import { AppError } from '@/core/errors';
import { id, ids, z } from '@/lib/validation';
import { customerInput } from './input';
import { customers } from './schema';

export const createCustomer = defineAction({ permission: 'customers.write', input: customerInput }, async ({ ctx, tx, input, audit }) => {
  const [customer] = await tx
    .insert(customers)
    .values({ ...input, orgId: ctx.org.id, createdBy: ctx.user.id })
    .returning();
  await audit({ action: 'customer.created', entity: { type: 'customer', id: customer.id, label: customer.name } });
  return { id: customer.id, name: customer.name };
});

export const updateCustomer = defineAction(
  { permission: 'customers.write', input: z.object({ id: id(), values: customerInput }) },
  async ({ tx, input, audit }) => {
    const [before] = await tx.select().from(customers).where(eq(customers.id, input.id));
    if (!before) throw new AppError('not_found');
    const [after] = await tx.update(customers).set(input.values).where(eq(customers.id, input.id)).returning();
    await audit({
      action: 'customer.updated',
      entity: { type: 'customer', id: after.id, label: after.name },
      changes: changesBetween(before, after)
    });
    return { id: after.id, name: after.name };
  }
);

/**
 * Customers are archived, never deleted: their invoices must keep pointing at a real record. Archived
 * customers leave the lists and pickers.
 */
export const setCustomersArchived = defineAction(
  { permission: 'customers.write', input: z.object({ ids: ids(), archived: z.boolean() }) },
  async ({ tx, input, audit }) => {
    const rows = await tx
      .update(customers)
      .set({ archivedAt: input.archived ? new Date() : null })
      .where(and(inArray(customers.id, input.ids), input.archived ? isNull(customers.archivedAt) : isNotNull(customers.archivedAt)))
      .returning({ id: customers.id, name: customers.name });
    for (const row of rows) {
      await audit({ action: input.archived ? 'customer.archived' : 'customer.restored', entity: { type: 'customer', id: row.id, label: row.name } });
    }
    return { count: rows.length };
  }
);
