'use server';

import { eq } from 'drizzle-orm';
import { defineAction } from '@/core/context/define-action';
import { SENDING } from '@/core/documents/settings';
import { AppError } from '@/core/errors';
import { enqueue } from '@/core/jobs/jobs';
import { notifyHolders } from '@/core/notifications/notify';
import { changeSettings } from '@/core/settings/settings';
import { formatAmount } from '@/lib/money';
import { decimal, id, optionalText, z } from '@/lib/validation';
import { contactOf } from '../customers/queries';
import { invoiceById } from '../invoicing/service';
import { NEXT_STEPS, quotationInput } from './input';
import { emailQuotation } from './jobs';
import { quotations } from './schema';
import { convertQuotation as convert, quotationById, saveQuotation as save } from './service';
import { quotationSettings } from './settings';

const byId = z.object({ id: id() });

export const saveQuotation = defineAction(
  { permission: 'quotations.write', input: z.object({ id: id().optional(), version: z.string().optional(), values: quotationInput }) },
  async ({ ctx, tx, input, audit }) => {
    const savedId = await save(tx, ctx, input.values, input);
    const saved = (await quotationById(tx, savedId))!;
    await audit({
      action: input.id ? 'quotation.updated' : 'quotation.created',
      entity: { type: 'quotation', id: savedId, label: saved.number },
      changes: { total: { to: formatAmount(saved.total, saved.currency) } }
    });
    return { id: savedId };
  }
);

export const setQuotationStatus = defineAction(
  { permission: 'quotations.write', input: z.object({ id: id(), status: z.enum(['draft', 'sent', 'accepted', 'rejected']) }) },
  async ({ ctx, tx, input, audit }) => {
    const current = await quotationById(tx, input.id);
    if (!current) throw new AppError('not_found');
    if (current.convertedInvoiceId || !(NEXT_STEPS[current.status] as readonly string[]).includes(input.status)) throw new AppError('quotation_locked');
    await tx.update(quotations).set({ status: input.status }).where(eq(quotations.id, input.id));
    await audit({
      action: `quotation.${input.status === 'draft' ? 'reopened' : input.status}`,
      entity: { type: 'quotation', id: current.id, label: current.number }
    });
    if (input.status === 'accepted') {
      await notifyHolders(tx, ctx.org.id, 'quotations.convert', {
        type: 'quotation_accepted',
        params: { number: current.number!, amount: formatAmount(current.total, current.currency) },
        href: `/quotations/${current.id}`,
        except: ctx.user.id
      });
    }
  }
);

const conversion = z.object({ id: id(), exchangeRate: decimal({ scale: 8, positive: true, max: 1_000_000 }).optional() });

export const convertQuotation = defineAction({ permission: 'quotations.convert', input: conversion }, async ({ ctx, tx, input, audit }) => {
  const invoiceId = await convert(tx, ctx, input.id, input.exchangeRate);
  const quotation = (await quotationById(tx, input.id))!;
  await audit({ action: 'quotation.converted', entity: { type: 'quotation', id: quotation.id, label: quotation.number } });
  const invoice = (await invoiceById(tx, invoiceId))!;
  return { id: invoiceId, changed: invoice.total !== quotation.total };
});

export const mailQuotation = defineAction({ permission: 'quotations.write', limit: SENDING, input: byId }, async ({ ctx, tx, input, audit }) => {
  const quotation = await quotationById(tx, input.id);
  if (!quotation) throw new AppError('not_found');
  if (!(await contactOf(tx, quotation)).email) throw new AppError('customer_no_email');
  await enqueue(tx, emailQuotation, { quotationId: quotation.id }, { orgId: ctx.org.id });
  if (quotation.status === 'draft') await tx.update(quotations).set({ status: 'sent' }).where(eq(quotations.id, quotation.id));
  await audit({ action: 'quotation.sent', entity: { type: 'quotation', id: quotation.id, label: quotation.number } });
});

export const deleteQuotation = defineAction({ permission: 'quotations.write', input: byId }, async ({ tx, input, audit }) => {
  const [row] = await tx.delete(quotations).where(eq(quotations.id, input.id)).returning();
  if (!row) throw new AppError('not_found');
  await audit({ action: 'quotation.deleted', entity: { type: 'quotation', id: row.id, label: row.number } });
});

export const saveQuotationSettings = defineAction(
  { permission: 'settings.manage', input: z.object({ validityDays: z.number().int().min(1).max(365), terms: optionalText(4000) }) },
  async ({ ctx, tx, input, audit }) => {
    await changeSettings(tx, ctx.org.id, quotationSettings, { ...input, terms: input.terms ?? '' }, audit);
  }
);
