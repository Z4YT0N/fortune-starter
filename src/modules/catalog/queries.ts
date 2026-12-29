import 'server-only';
import { and, asc, eq, isNull } from 'drizzle-orm';
import type { Tx } from '@/core/db/client';
import { matches } from '@/core/lists/define-list';
import { products } from './schema';

export async function productById(tx: Tx, id: string) {
  const [row] = await tx.select().from(products).where(eq(products.id, id));
  return row ?? null;
}

export const findProducts = (tx: Tx, q: string, limit = 8) =>
  tx
    .select({
      id: products.id,
      name: products.name,
      nameEn: products.nameEn,
      sku: products.sku,
      description: products.description,
      unit: products.unit,
      unitPrice: products.unitPrice,
      taxRateId: products.taxRateId
    })
    .from(products)
    .where(and(isNull(products.archivedAt), q ? matches(products.searchText, q) : undefined))
    .orderBy(asc(products.name))
    .limit(limit);
export type ProductOption = Awaited<ReturnType<typeof findProducts>>[number];
