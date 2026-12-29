'use server';

import { and, eq, isNull, ne } from 'drizzle-orm';
import { withOrg } from '@/core/context/context';
import { defineAction, defineLongAction } from '@/core/context/define-action';
import { AppError } from '@/core/errors';
import { SENDING } from '@/core/documents/settings';
import { whatsappNumber } from '@/core/integrations/whatsapp';
import { enqueue } from '@/core/jobs/jobs';
import { notifyHolders } from '@/core/notifications/notify';
import { changeSettings } from '@/core/settings/settings';
import { currencyExponent, formatAmount, parseDecimal, toMinor, toSafeNumber } from '@/lib/money';
import { id, optionalText, text, z } from '@/lib/validation';
import { contactOf } from '../customers/queries';
import { invoiceInput, paymentInput } from './input';
import { sendInvoice as sendJob } from './jobs';
import { closePages, openPaymentPage, syncPaymentPage } from './payments';
import { gatewayReceipts, invoices, paymentLinks, payments } from './schema';
import { draftCreditNote, invoiceById, issueInvoice as issue, saveDraft } from './service';
import { invoicingSettings } from './settings';

const byId = z.object({ id: id() });

export const saveInvoice = defineAction(
  { permission: 'invoices.write', input: z.object({ id: id().optional(), version: z.iso.datetime().optional(), values: invoiceInput }) },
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
export const issueInvoice = defineAction(
  { permission: 'invoices.write', input: z.object({ id: id(), version: z.iso.datetime() }) },
  async ({ ctx, tx, input, audit }) => {
    const draft = await invoiceById(tx, input.id);
    if (!draft) throw new AppError('not_found');
    if (!ctx.can(draft.kind === 'credit_note' ? 'invoices.credit' : 'invoices.issue')) throw new AppError('forbidden');
    const issued = await issue(tx, ctx, input.id, input.version);
    if (issued.originalInvoiceId) await enqueue(tx, closePages, { invoiceId: issued.originalInvoiceId }, { orgId: ctx.org.id });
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
  }
);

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
  await enqueue(tx, closePages, { invoiceId }, { orgId: ctx.org.id });
  await audit({
    action: payment.kind === 'refund' ? 'payment.refunded' : 'payment.recorded',
    entity: { type: 'invoice', id: invoice.id, label: invoice.number },
    changes: { amount: { to: formatAmount(amount, invoice.currency) }, receipt: { to: payment.number } }
  });
  return { number: payment.number! };
});

export const voidPayment = defineAction(
  { permission: 'payments.void', input: z.object({ id: id(), reason: text(300) }) },
  async ({ ctx, tx, input, audit }) => {
    const [payment] = await tx.update(payments).set({ voidedAt: new Date(), voidReason: input.reason }).where(eq(payments.id, input.id)).returning();
    if (!payment) throw new AppError('not_found');
    await enqueue(tx, closePages, { invoiceId: payment.invoiceId }, { orgId: ctx.org.id });
    await audit({
      action: 'payment.voided',
      entity: { type: 'invoice', id: payment.invoiceId, label: payment.number },
      changes: { reason: { to: input.reason } }
    });
  }
);

export const sendInvoice = defineAction(
  { permission: 'invoices.issue', limit: SENDING, input: z.object({ id: id(), channel: z.enum(['email', 'whatsapp']) }) },
  async ({ ctx, tx, input, audit }) => {
    const invoice = await invoiceById(tx, input.id);
    if (!invoice || invoice.status !== 'issued') throw new AppError('not_found');
    const contact = await contactOf(tx, invoice);
    if (input.channel === 'email' && !contact.email) throw new AppError('customer_no_email');
    if (input.channel === 'whatsapp' && !whatsappNumber(contact.phone)) throw new AppError('customer_no_phone');
    await enqueue(tx, sendJob, { invoiceId: invoice.id, channel: input.channel, reason: 'issued' }, { orgId: ctx.org.id });
    await audit({ action: 'invoice.sent', entity: { type: 'invoice', id: invoice.id, label: invoice.number }, changes: { channel: { to: input.channel } } });
  }
);

const GATEWAY = { name: 'gateway', max: 60, seconds: 600 };

export const createPaymentLink = defineLongAction({ permission: 'payments.record', input: byId, limit: GATEWAY }, async ({ ctx, input }) => ({
  url: await openPaymentPage(ctx, input.id)
}));

/** Asks the gateway about every page of this invoice, for when a notification got lost. */
export const refreshPayments = defineLongAction({ permission: 'payments.record', input: byId, limit: GATEWAY }, async ({ ctx, input }) => {
  const links = await withOrg(ctx, (tx) =>
    tx
      .select({ id: paymentLinks.id })
      .from(paymentLinks)
      .where(and(eq(paymentLinks.invoiceId, input.id), ne(paymentLinks.status, 'paid')))
  );
  for (const link of links) await syncPaymentPage(ctx.org.id, link.id);
});

export const markReceiptHandled = defineAction({ permission: 'payments.record', input: byId }, async ({ ctx, tx, input, audit }) => {
  const [receipt] = await tx
    .update(gatewayReceipts)
    .set({ handledAt: new Date(), handledBy: ctx.user.id })
    .where(and(eq(gatewayReceipts.id, input.id), isNull(gatewayReceipts.paymentId), isNull(gatewayReceipts.handledAt)))
    .returning();
  if (!receipt) throw new AppError('not_found');
  await audit({
    action: 'payment.receipt_handled',
    entity: { type: 'invoice', id: receipt.invoiceId, label: receipt.gatewayRef },
    changes: { amount: { to: formatAmount(receipt.amount, receipt.currency) } }
  });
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
    await changeSettings(tx, ctx.org.id, invoicingSettings, { ...input, terms: input.terms ?? '' }, audit);
  }
);
