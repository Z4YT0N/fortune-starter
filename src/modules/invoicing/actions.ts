'use server';

import { eq } from 'drizzle-orm';
import { defineAction } from '@/core/context/define-action';
import { AppError } from '@/core/errors';
import { whatsappNumber } from '@/core/integrations/whatsapp';
import { enqueue } from '@/core/jobs/jobs';
import { notifyHolders } from '@/core/notifications/notify';
import { currencyExponent, formatAmount, parseDecimal, toMinor, toSafeNumber } from '@/lib/money';
import { id, optionalText, text, z } from '@/lib/validation';
import { invoiceInput, paymentInput } from './input';
import { sendInvoice as sendJob } from './jobs';
import { balanceOf, openPaymentPage, syncPaymentPage } from './payments';
import { invoices, paymentLinks, payments } from './schema';
import { draftCreditNote, invoiceById, issueInvoice as issue, saveDraft } from './service';

const byId = z.object({ id: id() });

export const saveInvoice = defineAction(
  { permission: 'invoices.write', input: z.object({ id: id().optional(), version: z.string().optional(), values: invoiceInput }) },
  async ({ ctx, tx, input, audit }) => {
    const savedId = await saveDraft(tx, ctx, input.values, input);
    const saved = (await invoiceById(tx, savedId))!;
    await audit({
      action: input.id ? 'invoice.updated' : 'invoice.created',
      entity: { type: 'invoice', id: savedId, label: saved.buyer.name },
      changes: { total: { to: formatAmount(saved.total, saved.currency) } }
    });
    return { id: savedId };
  }
);

/** Issues a draft. The permission differs for credit notes; the service and the database check it. */
export const issueInvoice = defineAction({ permission: 'invoices.write', input: byId }, async ({ ctx, tx, input, audit }) => {
  const draft = await invoiceById(tx, input.id);
  if (!draft) throw new AppError('not_found');
  if (!ctx.can(draft.kind === 'credit_note' ? 'invoices.credit' : 'invoices.issue')) throw new AppError('forbidden');
  const issued = await issue(tx, ctx, input.id);
  const amount = formatAmount(issued.total, issued.currency);
  await audit({
    action: issued.kind === 'credit_note' ? 'invoice.credited' : 'invoice.issued',
    entity: { type: 'invoice', id: issued.id, label: issued.number },
    changes: { total: { to: amount } }
  });
  await notifyHolders(tx, ctx.org.id, 'payments.record', {
    type: 'invoice_issued',
    params: { who: ctx.user.name, number: issued.number!, amount },
    href: `/invoices/${issued.id}`,
    except: ctx.user.id
  });
  return { id: issued.id, number: issued.number! };
});

export const deleteDraft = defineAction({ permission: 'invoices.write', input: byId }, async ({ tx, input, audit }) => {
  const [draft] = await tx.delete(invoices).where(eq(invoices.id, input.id)).returning();
  if (!draft) throw new AppError('not_found');
  await audit({ action: 'invoice.deleted', entity: { type: 'invoice', id: draft.id, label: draft.buyer.name } });
});

export const startCreditNote = defineAction({ permission: 'invoices.credit', input: byId }, async ({ ctx, tx, input, audit }) => {
  const noteId = await draftCreditNote(tx, ctx, input.id);
  const note = (await invoiceById(tx, noteId))!;
  await audit({ action: 'invoice.created', entity: { type: 'invoice', id: noteId, label: note.reference } });
  return { id: noteId };
});

export const recordPayment = defineAction({ permission: 'payments.record', input: paymentInput }, async ({ ctx, tx, input, audit }) => {
  const { invoiceId, amount: typed, ...details } = input;
  const invoice = await invoiceById(tx, invoiceId);
  if (!invoice) throw new AppError('not_found');
  const exponent = currencyExponent(invoice.currency);
  const value = parseDecimal(typed);
  // 10.005 riyals does not exist. Rounding it silently would record something nobody typed.
  if (value.scale > exponent) throw new AppError('invalid_input', {}, { amount: 'decimals' });
  const amount = toSafeNumber(toMinor(value, exponent));
  const [payment] = await tx
    .insert(payments)
    .values({ ...details, invoiceId, amount, orgId: ctx.org.id, currency: invoice.currency })
    .returning();
  await audit({
    action: payment.kind === 'refund' ? 'payment.refunded' : 'payment.recorded',
    entity: { type: 'invoice', id: invoice.id, label: invoice.number },
    changes: { amount: { to: formatAmount(amount, invoice.currency) }, receipt: { to: payment.number } }
  });
  return { number: payment.number! };
});

export const voidPayment = defineAction({ permission: 'payments.void', input: z.object({ id: id(), reason: text(300) }) }, async ({ tx, input, audit }) => {
  const [payment] = await tx.update(payments).set({ voidedAt: new Date(), voidReason: input.reason }).where(eq(payments.id, input.id)).returning();
  if (!payment) throw new AppError('not_found');
  await audit({
    action: 'payment.voided',
    entity: { type: 'invoice', id: payment.invoiceId, label: payment.number },
    changes: { reason: { to: input.reason } }
  });
});

export const sendInvoice = defineAction(
  { permission: 'invoices.issue', input: z.object({ id: id(), channel: z.enum(['email', 'whatsapp']) }) },
  async ({ ctx, tx, input, audit }) => {
    const invoice = await invoiceById(tx, input.id);
    if (!invoice || invoice.status !== 'issued') throw new AppError('not_found');
    if (input.channel === 'email' && !invoice.buyer.email) throw new AppError('customer_no_email');
    if (input.channel === 'whatsapp' && !whatsappNumber(invoice.buyer.phone)) throw new AppError('customer_no_phone');
    await enqueue(tx, sendJob, { invoiceId: invoice.id, channel: input.channel, reason: 'issued' }, { orgId: ctx.org.id });
    await audit({ action: 'invoice.sent', entity: { type: 'invoice', id: invoice.id, label: invoice.number }, changes: { channel: { to: input.channel } } });
  }
);

export const createPaymentLink = defineAction({ permission: 'payments.record', input: byId }, async ({ ctx, tx, input }) => ({
  url: await openPaymentPage(tx, ctx, input.id)
}));

/** Asks the gateway about every open page of this invoice, for when a notification got lost. */
export const refreshPayments = defineAction({ permission: 'payments.record', input: byId }, async ({ ctx, tx, input }) => {
  const links = await tx.select({ id: paymentLinks.id, status: paymentLinks.status }).from(paymentLinks).where(eq(paymentLinks.invoiceId, input.id));
  for (const link of links) if (link.status === 'open') await syncPaymentPage(ctx.org.id, link.id);
  return { balance: (await balanceOf(tx, input.id))?.balance ?? 0 };
});

export const saveInvoicingSettings = defineAction(
  {
    permission: 'settings.manage',
    input: z.object({
      paymentTermDays: z.number().int().min(0).max(365),
      terms: optionalText(4000),
      overdueReminders: z.boolean(),
      reminderEveryDays: z.number().int().min(1).max(90)
    })
  },
  async ({ ctx, tx, input, audit }) => {
    const { writeSettings } = await import('@/core/settings/settings');
    const { invoicingSettings } = await import('./settings');
    await writeSettings(tx, ctx.org.id, invoicingSettings, { ...input, terms: input.terms ?? '' });
    await audit({ action: 'settings.updated', entity: { type: 'settings', label: 'invoicing' } });
  }
);
