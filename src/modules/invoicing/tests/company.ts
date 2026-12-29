import { eq } from 'drizzle-orm';
import type { Context, Organisation } from '@/core/context/context';
import type { DocumentInputValues } from '@/core/documents/input';
import { taxRates } from '@/core/documents/schema';
import { createDefaultTaxRates } from '@/core/documents/tax-rates';
import { organisations } from '@/core/organisations/schema';
import { as, newOrg } from '@tests/integration/helpers';
import { customers } from '../../customers/schema';
import { invoiceInput } from '../input';
import { invoiceBalances } from '../schema';
import { issueInvoice, saveDraft } from '../service';

/** A company that can issue invoices, for the tests of every module that builds on them. */
export type Company = {
  userId: string;
  orgId: string;
  ctx: Context;
  customerId: string;
  rate: string;
  zero: string;
  document: (over?: Partial<DocumentInputValues>) => DocumentInputValues;
};

export async function company(): Promise<Company> {
  const made = await newOrg();
  return as(made, async (tx) => {
    await createDefaultTaxRates(tx, made.orgId);
    const rates = await tx.select().from(taxRates);
    const [customer] = await tx
      .insert(customers)
      .values({
        orgId: made.orgId,
        type: 'business',
        name: 'عميل الاختبار',
        vatNumber: '310122393500003',
        buildingNo: '1234',
        street: 'شارع',
        district: 'حي',
        city: 'جدة',
        postalCode: '12211',
        country: 'SA'
      })
      .returning();
    const [org] = await tx.select().from(organisations).where(eq(organisations.id, made.orgId));
    const rate = rates.find((row) => row.isDefault)!.id;
    return {
      userId: made.userId,
      orgId: made.orgId,
      ctx: { org: org as Organisation, user: { id: made.userId, name: 'المالك', email: made.email, twoFactorEnabled: false } } as Context,
      customerId: customer.id,
      rate,
      zero: rates.find((row) => row.category === 'Z')!.id,
      document: (over = {}) => ({
        customerId: customer.id,
        currency: 'SAR',
        discountType: 'percent',
        discountValue: '0',
        reference: null,
        notes: null,
        terms: null,
        lines: [
          {
            productId: null,
            name: 'خدمة',
            nameEn: null,
            description: null,
            quantity: '2',
            unit: 'يوم',
            unitPrice: '100',
            discountPercent: '0',
            taxRateId: rate
          }
        ],
        ...over
      })
    };
  });
}

export const invoice = (co: Company, over: Partial<DocumentInputValues> & { exchangeRate?: string } = {}) =>
  as(co, async (tx) => issueInvoice(tx, co.ctx, await saveDraft(tx, co.ctx, invoiceInput.parse({ exchangeRate: '1', ...co.document(over) }))));

export const balance = async (co: Company, id: string) => (await as(co, (tx) => tx.select().from(invoiceBalances).where(eq(invoiceBalances.invoiceId, id))))[0];
