'use server';

import { and, eq, inArray, isNotNull, isNull } from 'drizzle-orm';
import { changesBetween } from '@/core/audit/audit';
import { defineAction } from '@/core/context/define-action';
import { AppError } from '@/core/errors';
import { id, ids, z } from '@/lib/validation';
import { productInput } from './input';
import { products } from './schema';

export const createProduct = defineAction({ permission: 'products.write', input: productInput }, async ({ ctx, tx, input, audit }) => {
  const [product] = await tx
    .insert(products)
    .values({ ...input, orgId: ctx.org.id, createdBy: ctx.user.id })
    .returning();
  await audit({ action: 'product.created', entity: { type: 'product', id: product.id, label: product.name } });
  return { id: product.id };
});

export const updateProduct = defineAction(
  { permission: 'products.write', input: z.object({ id: id(), values: productInput }) },
  async ({ tx, input, audit }) => {
    const [before] = await tx.select().from(products).where(eq(products.id, input.id));
    if (!before) throw new AppError('not_found');
    const [after] = await tx.update(products).set(input.values).where(eq(products.id, input.id)).returning();
    await audit({ action: 'product.updated', entity: { type: 'product', id: after.id, label: after.name }, changes: changesBetween(before, after) });
    return { id: after.id };
  }
);

export const setProductsArchived = defineAction(
  { permission: 'products.write', input: z.object({ ids: ids(), archived: z.boolean() }) },
  async ({ tx, input, audit }) => {
    const rows = await tx
      .update(products)
      .set({ archivedAt: input.archived ? new Date() : null })
      .where(and(inArray(products.id, input.ids), input.archived ? isNull(products.archivedAt) : isNotNull(products.archivedAt)))
      .returning({ id: products.id, name: products.name });
    for (const row of rows) {
      await audit({ action: input.archived ? 'product.archived' : 'product.restored', entity: { type: 'product', id: row.id, label: row.name } });
    }
    return { count: rows.length };
  }
);
