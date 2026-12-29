import 'server-only';
import { and, eq, gt, isNotNull, lt } from 'drizzle-orm';
import { createTranslator } from 'next-intl';
import { z } from 'zod';
import { isLocale } from '@/i18n/locale';
import { loadMessages } from '@/i18n/messages';
import { withContext, type Tx } from '@/core/db/client';
import { htmlToPdf } from '@/core/documents/pdf';
import { renderSource } from '@/core/documents/serve';
import { shareLink } from '@/core/documents/share';
import { emailSender } from '@/core/integrations/email';
import { emailLayout } from '@/core/integrations/email/layout';
import { whatsappNumber, whatsappSender } from '@/core/integrations/whatsapp';
import { defineJob, enqueue, type JobDefinition } from '@/core/jobs/jobs';
import type { DailySchedule } from '@/core/jobs/schedule';
import { notifyHolders } from '@/core/notifications/notify';
import { organisations } from '@/core/organisations/schema';
import { readSettings } from '@/core/settings/settings';
import { daysBetween, formatDay } from '@/lib/dates';
import { currencyLabel, formatAmount } from '@/lib/money';
import { localName } from '@/lib/text';
import { contactOf } from '../customers/queries';
import { customers } from '../customers/schema';
import { invoiceBalances, invoices } from './schema';
import { balanceOf, closeStalePages } from './payments';
import { invoiceById } from './service';
import { invoicingSettings } from './settings';

const MAX_ATTEMPTS = 6;

/** Sends an issued document to the customer. The payload names records only; everything else is read now. */
export const sendInvoice = defineJob({
  type: 'invoicing.send',
  maxAttempts: MAX_ATTEMPTS,
  payload: z.object({ invoiceId: z.uuid(), channel: z.enum(['email', 'whatsapp']), reason: z.enum(['issued', 'overdue']) }),
  async run({ payload, orgId, attempt }) {
    const identity = { system: true, orgId: orgId! };
    const data = await withContext(identity, async (tx) => {
      const [org] = await tx.select().from(organisations).where(eq(organisations.id, orgId!));
      const invoice = await invoiceById(tx, payload.invoiceId);
      const balance = await balanceOf(tx, payload.invoiceId);
      const contact = invoice && (await contactOf(tx, invoice));
      const document = payload.channel === 'email' ? await renderSource(tx, orgId!, 'invoice', payload.invoiceId, { inlineFonts: true }) : null;
      return { org, invoice, contact, balance, document };
    });
    const { org, invoice, contact, balance, document } = data;
    if (!invoice?.number) return;
    // Paid since the reminder was planned.
    if (payload.reason === 'overdue' && (!balance || balance.balance <= 0)) return;

    const locale = isLocale(org.defaultLocale) ? org.defaultLocale : 'ar';
    const t = createTranslator({ locale, messages: await loadMessages(locale), namespace: 'invoicing.messages' });
    const kind = invoice.kind === 'credit_note' ? 'credit_note' : payload.reason;
    const values = {
      customer: localName(invoice.buyer, locale),
      org: localName(org, locale),
      number: invoice.number,
      amount: `${formatAmount(payload.reason === 'overdue' ? balance!.balance : invoice.total, invoice.currency)} ${currencyLabel(invoice.currency, locale)}`,
      due: formatDay(invoice.dueDate)
    };
    const to = payload.channel === 'email' ? contact!.email : whatsappNumber(contact!.phone);
    try {
      if (!to) throw new Error('The customer has no address for this channel.');
      const link = shareLink({ orgId: orgId!, type: 'invoice', id: invoice.id });
      if (payload.channel === 'whatsapp') {
        await whatsappSender().send({
          to,
          template: `invoice_${kind}`,
          language: locale,
          variables: [values.customer, values.number, values.amount, link],
          preview: `${t(`${kind}.body`, values)}\n${link}`
        });
      } else {
        const message = emailLayout({ locale, title: t(`${kind}.title`, values), body: t(`${kind}.body`, values), action: { label: t('open'), url: link } });
        await emailSender().send({
          to,
          subject: t(`${kind}.subject`, values),
          ...message,
          attachments: [{ filename: `${invoice.number}.pdf`, content: Buffer.from(await htmlToPdf(document!.html)), contentType: 'application/pdf' }]
        });
      }
    } catch (error) {
      if (attempt >= MAX_ATTEMPTS) {
        await withContext(identity, (tx) =>
          notifyHolders(tx, orgId!, 'invoices.issue', {
            type: 'send_failed',
            params: { number: invoice.number!, to: values.customer },
            href: `/invoices/${invoice.id}`
          })
        );
      }
      throw error;
    }
  }
});

/** Finds overdue invoices that are due for a reminder today and sends one message for each. */
const remindOverdue = defineJob({
  type: 'invoicing.reminders',
  payload: z.object({ day: z.string() }),
  async run({ payload, orgId }) {
    await withContext({ system: true, orgId: orgId! }, async (tx) => {
      const { reminderEveryDays } = await readSettings(tx, orgId!, invoicingSettings);
      const late = await tx
        .select({ id: invoices.id, dueDate: invoices.dueDate, email: customers.email })
        .from(invoices)
        .innerJoin(invoiceBalances, eq(invoiceBalances.invoiceId, invoices.id))
        .innerJoin(customers, eq(customers.id, invoices.customerId))
        .where(and(isNotNull(customers.email), gt(invoiceBalances.balance, 0), isNotNull(invoices.dueDate), lt(invoices.dueDate, payload.day)));
      for (const invoice of late) {
        if (daysBetween(invoice.dueDate!, payload.day) % reminderEveryDays !== 0) continue;
        await enqueue(tx, sendInvoice, { invoiceId: invoice.id, channel: 'email', reason: 'overdue' }, { orgId, key: `reminder:${invoice.id}:${payload.day}` });
      }
    });
  }
});

/** Added whenever the amount due changes. */
export const closePages = defineJob({
  type: 'invoicing.close_pages',
  payload: z.object({ invoiceId: z.uuid() }),
  run: ({ payload, orgId }) => closeStalePages(orgId!, payload.invoiceId)
});

export const invoicingJobs = [sendInvoice, remindOverdue, closePages] as JobDefinition[];
export const invoicingSchedules: DailySchedule[] = [
  {
    key: 'invoicing.reminders',
    hour: 10,
    job: remindOverdue as JobDefinition,
    enabled: async (tx: Tx, orgId) => (await readSettings(tx, orgId, invoicingSettings)).overdueReminders
  }
];
