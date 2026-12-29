import 'server-only';
import { and, eq, inArray, lt } from 'drizzle-orm';
import { z } from 'zod';
import { env } from '@/config/env';
import { audit } from '@/core/audit/audit';
import { withOrg, type Context } from '@/core/context/context';
import { withContext, type Tx } from '@/core/db/client';
import { AppError } from '@/core/errors';
import { paymentGateway } from '@/core/integrations/payments';
import { defineJob, enqueue } from '@/core/jobs/jobs';
import { log } from '@/core/log';
import { notifyHolders } from '@/core/notifications/notify';
import { formatAmount } from '@/lib/money';
import { todayIn } from '@/lib/dates';
import { organisations } from '@/core/organisations/schema';
import { gatewayReceipts, invoiceBalances, paymentLinks, payments } from './schema';
import { invoiceById, lockInvoice } from './service';

export async function balanceOf(tx: Tx, invoiceId: string) {
  const [row] = await tx.select().from(invoiceBalances).where(eq(invoiceBalances.invoiceId, invoiceId));
  return row ?? null;
}

/**
 * Opens a page where the customer pays what is still due. An open page for the same amount is reused. The row is
 * reserved first and filled in once the gateway has answered, so two people who ask at once cannot open two pages.
 */
export async function openPaymentPage(ctx: Context, invoiceId: string): Promise<string> {
  const gateway = paymentGateway();
  if (!gateway) throw new AppError('online_payment_off');
  // A page the gateway does not want to close must not stop the invoice from being paid. Money that still arrives there
  // is kept as a receipt.
  await closeStalePages(ctx.org.id, invoiceId).catch((err) => log.warn({ err, invoice: invoiceId }, 'an old payment page could not be closed'));

  const reserved = await withOrg(ctx, async (tx) => {
    const invoice = await invoiceById(tx, invoiceId);
    if (!invoice) throw new AppError('not_found');
    const due = (await balanceOf(tx, invoiceId))?.balance ?? 0;
    if (due <= 0) throw new AppError('nothing_due');
    // Left behind by a server that stopped in the middle.
    const abandoned = and(
      eq(paymentLinks.invoiceId, invoiceId),
      eq(paymentLinks.status, 'creating'),
      lt(paymentLinks.createdAt, new Date(Date.now() - 60_000))
    );
    await tx.update(paymentLinks).set({ status: 'closed' }).where(abandoned);
    const [link] = await tx
      .insert(paymentLinks)
      .values({ orgId: ctx.org.id, invoiceId, gateway: gateway.name, amount: due, currency: invoice.currency, createdBy: ctx.user.id })
      .onConflictDoNothing()
      .returning();
    if (link) return { link, invoice };
    const same = and(
      eq(paymentLinks.invoiceId, invoiceId),
      eq(paymentLinks.gateway, gateway.name),
      eq(paymentLinks.amount, due),
      eq(paymentLinks.status, 'open')
    );
    const [open] = await tx.select().from(paymentLinks).where(same);
    if (!open) throw new AppError('payment_page_busy');
    return { url: open.url! };
  });
  if (reserved.url !== undefined) return reserved.url;

  const { link, invoice } = reserved;
  const save = (values: Partial<typeof paymentLinks.$inferInsert>) =>
    withOrg(ctx, async (tx) => {
      await tx.update(paymentLinks).set(values).where(eq(paymentLinks.id, link.id));
    });
  let page;
  try {
    page = await gateway.createPage({
      amount: link.amount,
      currency: link.currency,
      description: `${ctx.org.name} - ${invoice.number}`,
      returnUrl: `${env().APP_URL}/pay/thanks`,
      notifyUrl: `${env().APP_URL}/api/webhooks/payments/${ctx.org.id}/${link.id}`
    });
  } catch (error) {
    await save({ status: 'closed' });
    throw error;
  }
  await save({ status: 'open', gatewayRef: page.ref, url: page.url });

  // Asked after the page is visible to others: a payment recorded before this moment is seen here, and one recorded
  // later closes the page itself.
  const current = await withOrg(ctx, async (tx) => {
    if ((await balanceOf(tx, invoiceId))?.balance === link.amount) return true;
    await enqueue(tx, closePages, { invoiceId }, { orgId: ctx.org.id });
    return false;
  });
  if (!current) throw new AppError('changed_meanwhile');
  return page.url;
}

/**
 * Asks the gateway what happened to a payment page and records money that arrived. Called by the
 * notification address and by the refresh button; safe to call any number of times, because a gateway
 * payment number is unique per organisation. A closed page is asked as well: a customer who had already started can
 * still have paid.
 */
export async function syncPaymentPage(orgId: string, linkId: string) {
  const system = { system: true, orgId };
  const [link] = await withContext(system, (tx) => tx.select().from(paymentLinks).where(eq(paymentLinks.id, linkId)));
  const gateway = paymentGateway();
  if (!link?.gatewayRef || gateway?.name !== link.gateway) return;
  const status = await gateway.status(link.gatewayRef);
  if (status.state === 'open' && !status.payments.length) return;

  await withContext(system, async (tx) => {
    const invoice = await lockInvoice(tx, link.invoiceId);
    const [org] = await tx.select({ timezone: organisations.timezone }).from(organisations).where(eq(organisations.id, orgId));
    for (const received of status.payments) {
      const receipt = {
        orgId,
        invoiceId: invoice.id,
        linkId: link.id,
        gateway: link.gateway,
        gatewayRef: received.id,
        amount: received.amount,
        currency: received.currency
      };
      const [known] = await tx
        .select({ id: gatewayReceipts.id })
        .from(gatewayReceipts)
        .where(and(eq(gatewayReceipts.gateway, link.gateway), eq(gatewayReceipts.gatewayRef, received.id)));
      if (known) continue;
      const balance = await balanceOf(tx, invoice.id);
      if (received.currency !== invoice.currency || !balance || received.amount > balance.balance) {
        // Real money that does not fit, for example an invoice settled by transfer in the meantime. A person has
        // to decide. The receipt stays on the invoice's page until somebody marks it as handled.
        await tx.insert(gatewayReceipts).values(receipt);
        log.error({ invoice: invoice.number, gateway: link.gateway, ref: received.id }, 'online payment does not fit the invoice');
        await notifyHolders(tx, orgId, 'payments.record', {
          type: 'payment_unmatched',
          params: { number: invoice.number!, amount: formatAmount(received.amount, received.currency) },
          href: `/invoices/${invoice.id}`
        });
        continue;
      }
      const [payment] = await tx
        .insert(payments)
        .values({
          orgId,
          invoiceId: invoice.id,
          amount: received.amount,
          currency: received.currency,
          method: 'online',
          paidOn: todayIn(org.timezone),
          reference: received.id,
          gateway: link.gateway,
          gatewayRef: received.id
        })
        .returning();
      await tx.insert(gatewayReceipts).values({ ...receipt, paymentId: payment.id });
      await enqueue(tx, closePages, { invoiceId: invoice.id }, { orgId });
      await audit(
        tx,
        { orgId, userName: link.gateway },
        {
          action: 'payment.recorded',
          entity: { type: 'invoice', id: invoice.id, label: invoice.number },
          changes: { amount: { to: formatAmount(payment.amount, payment.currency) } }
        }
      );
      await notifyHolders(tx, orgId, 'payments.record', {
        type: 'payment_received',
        params: { number: invoice.number!, amount: formatAmount(received.amount, received.currency) },
        href: `/invoices/${invoice.id}`
      });
    }
    // Never back to open: another call may have closed the page while this one asked the gateway.
    const from = status.state === 'paid' ? (['open', 'closed'] as const) : (['open'] as const);
    if (status.state !== 'open')
      await tx
        .update(paymentLinks)
        .set({ status: status.state })
        .where(and(eq(paymentLinks.id, link.id), inArray(paymentLinks.status, from)));
  });
}

/**
 * Closes the open pages of an invoice that ask for another amount than what is due now, so that nobody pays a page
 * from before a bank transfer or a credit note. A page that was paid in the meantime is recorded instead.
 */
export async function closeStalePages(orgId: string, invoiceId: string) {
  const system = { system: true, orgId };
  const openPages = () =>
    withContext(system, async (tx) => {
      const due = (await balanceOf(tx, invoiceId))?.balance ?? 0;
      const links = await tx
        .select()
        .from(paymentLinks)
        .where(and(eq(paymentLinks.invoiceId, invoiceId), eq(paymentLinks.status, 'open')));
      return links.filter((link) => link.amount !== due);
    });
  const gateway = paymentGateway();
  for (const link of await openPages()) await syncPaymentPage(orgId, link.id);
  for (const link of await openPages()) {
    if (gateway?.name !== link.gateway) continue;
    await gateway.cancelPage(link.gatewayRef!);
    // Somebody may have paid in the moment before.
    await syncPaymentPage(orgId, link.id);
    await withContext(system, (tx) =>
      tx
        .update(paymentLinks)
        .set({ status: 'closed' })
        .where(and(eq(paymentLinks.id, link.id), eq(paymentLinks.status, 'open')))
    );
  }
}

/** Added in the same transaction as every change of the amount due. */
export const closePages = defineJob({
  type: 'invoicing.close_pages',
  payload: z.object({ invoiceId: z.uuid() }),
  run: ({ payload, orgId }) => closeStalePages(orgId!, payload.invoiceId)
});
