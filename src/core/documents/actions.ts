'use server';

import { eq } from 'drizzle-orm';
import { id, z } from '@/lib/validation';
import { defineAction } from '../context/define-action';
import { AppError } from '../errors';
import { taxRates } from './schema';
import { taxRateInput } from './tax-input';

export const saveTaxRate = defineAction(
  { permission: 'settings.manage', input: z.object({ id: id().optional(), values: taxRateInput }) },
  async ({ ctx, tx, input, audit }) => {
    // Documents copy the rate, so changing it here affects only documents saved from now on.
    const [row] = input.id
      ? await tx.update(taxRates).set(input.values).where(eq(taxRates.id, input.id)).returning()
      : await tx
          .insert(taxRates)
          .values({ ...input.values, orgId: ctx.org.id })
          .returning();
    if (!row) throw new AppError('not_found');
    await audit({ action: 'tax_rate.saved', entity: { type: 'tax_rate', id: row.id, label: row.name }, changes: { rate: { to: row.rate } } });
  }
);

export const setDefaultTaxRate = defineAction({ permission: 'settings.manage', input: z.object({ id: id() }) }, async ({ tx, input, audit }) => {
  await tx.update(taxRates).set({ isDefault: false }).where(eq(taxRates.isDefault, true));
  const [row] = await tx.update(taxRates).set({ isDefault: true, archivedAt: null }).where(eq(taxRates.id, input.id)).returning();
  if (!row) throw new AppError('not_found');
  await audit({ action: 'tax_rate.default_changed', entity: { type: 'tax_rate', id: row.id, label: row.name } });
});

export const archiveTaxRate = defineAction({ permission: 'settings.manage', input: z.object({ id: id() }) }, async ({ tx, input, audit }) => {
  const [row] = await tx.select().from(taxRates).where(eq(taxRates.id, input.id));
  if (!row) throw new AppError('not_found');
  if (row.isDefault) throw new AppError('tax_rate_default');
  await tx.update(taxRates).set({ archivedAt: new Date() }).where(eq(taxRates.id, row.id));
  await audit({ action: 'tax_rate.archived', entity: { type: 'tax_rate', id: row.id, label: row.name } });
});
