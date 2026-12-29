import 'server-only';
import { asc, desc, isNull } from 'drizzle-orm';
import type { Tx } from '../db/client';
import { taxRates } from './schema';

export type TaxRate = typeof taxRates.$inferSelect;

export const listTaxRates = (tx: Tx, options: { archived?: boolean } = {}) =>
  tx
    .select()
    .from(taxRates)
    .where(options.archived ? undefined : isNull(taxRates.archivedAt))
    .orderBy(desc(taxRates.isDefault), asc(taxRates.createdAt));

/** The rates a Saudi business starts with. */
export async function createDefaultTaxRates(tx: Tx, orgId: string) {
  await tx.insert(taxRates).values([
    { orgId, name: 'أساسية 15%', nameEn: 'Standard 15%', rate: '15', category: 'S', isDefault: true },
    {
      orgId,
      name: 'نسبة صفرية (صادرات)',
      nameEn: 'Zero-rated (export)',
      rate: '0',
      category: 'Z',
      reasonCode: 'VATEX-SA-32',
      reason: 'صادرات السلع من المملكة',
      reasonEn: 'Export of goods'
    },
    {
      orgId,
      name: 'معفى (خدمات مالية)',
      nameEn: 'Exempt (financial services)',
      rate: '0',
      category: 'E',
      reasonCode: 'VATEX-SA-29',
      reason: 'الخدمات المالية',
      reasonEn: 'Financial services'
    }
  ]);
}
