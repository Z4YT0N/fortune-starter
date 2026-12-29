import 'server-only';
import { and, eq } from 'drizzle-orm';
import { env } from '@/config/env';
import { audit } from '@/core/audit/audit';
import type { Context } from '@/core/context/context';
import { withContext, type Tx } from '@/core/db/client';
import { AppError } from '@/core/errors';
import { paymentGateway } from '@/core/integrations/payments';
import { log } from '@/core/log';
import { notifyHolders } from '@/core/notifications/notify';
import { formatAmount } from '@/lib/money';
import { todayIn } from '@/lib/dates';
import { organisations } from '@/core/organisations/schema';
import { invoiceBalances, paymentLinks, payments } from './schema';
import { lockInvoice } from './service';

export async function balanceOf(tx: Tx, invoiceId: string) {
  const [row] = await tx.select().from(invoiceBalances).where(eq(invoiceBalances.invoiceId, invoiceId));
  return row ?? null;
}

/** Opens a page where the customer pays what is still due. An open page for the same amount is reused. */
export async function openPaymentPage(tx: Tx, ctx: Context, invoiceId: string): Promise<string> {
  const gateway = paymentGateway();
  if (!gateway) throw new AppError('online_payment_off');
  const invoice = await lockInvoice(tx, invoiceId);
  const balance = await balanceOf(tx, invoiceId);
  if (!balance || balance.balance <= 0) throw new AppError('nothing_due');

  const [open] = await tx
    .select()
    .from(paymentLinks)
    .where(
      and(
        eq(paymentLinks.invoiceId, invoiceId),
        eq(paymentLinks.status, 'open'),
        eq(paymentLinks.gateway, gateway.name),
        eq(paymentLinks.amount, balance.balance)
      )
    );
  if (open) return open.url;

  const id = crypto.randomUUID();
  const page = await gateway.createPage({
    amount: balance.balance,
    currency: invoice.currency,
    description: `${ctx.org.name} - ${invoice.number}`,
    returnUrl: `${env().APP_URL}/pay/thanks`,
    notifyUrl: `${env().APP_URL}/api/webhooks/payments/${ctx.org.id}/${id}`
  });
  await tx.insert(paymentLinks).values({
    id,
    orgId: ctx.org.id,
    invoiceId,
    gateway: gateway.name,
    gatewayRef: page.ref,
    url: page.url,
    amount: balance.balance,
    currency: invoice.currency,
    createdBy: ctx.user.id
  });
  return page.url;
}

/**
 * Asks the gateway what happened to a payment page and records money that arrived. Called by the
 * notification address and by the refresh button; safe to call any number of times, because a gateway
 * payment number is unique per organisation.
 */
export async function syncPaymentPage(orgId: string, linkId: string) {
  const system = { system: true, orgId };
  const [link] = await withContext(system, (tx) => tx.select().from(paymentLinks).where(eq(paymentLinks.id, linkId)));
  const gateway = paymentGateway();
  if (!link || link.status !== 'open' || gateway?.name !== link.gateway) return;
  const status = await gateway.status(link.gatewayRef);
  if (status.state === 'open') return;

  await withContext(system, async (tx) => {
    const invoice = await lockInvoice(tx, link.invoiceId);
    const [org] = await tx.select({ timezone: organisations.timezone }).from(organisations).where(eq(organisations.id, orgId));
    for (const received of status.payments) {
      const known = await tx
        .select({ id: payments.id })
        .from(payments)
        .where(and(eq(payments.gateway, link.gateway), eq(payments.gatewayRef, received.id)));
      if (known.length) continue;
      const balance = await balanceOf(tx, invoice.id);
      if (received.currency !== invoice.currency || !balance || received.amount > balance.balance) {
        // Real money that does not fit, for example an invoice settled by transfer in the meantime. A
        // person has to decide; recording it wrongly or dropping it silently would both be worse.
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
    await tx.update(paymentLinks).set({ status: status.state }).where(eq(paymentLinks.id, link.id));
  });
}
