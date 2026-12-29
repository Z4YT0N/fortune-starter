import 'server-only';
import { eq } from 'drizzle-orm';
import { createTranslator } from 'next-intl';
import { z } from 'zod';
import { withContext } from '@/core/db/client';
import { htmlToPdf } from '@/core/documents/pdf';
import { renderSource } from '@/core/documents/serve';
import { shareLink } from '@/core/documents/share';
import { emailSender } from '@/core/integrations/email';
import { emailLayout } from '@/core/integrations/email/layout';
import { defineJob } from '@/core/jobs/jobs';
import { organisations } from '@/core/organisations/schema';
import { isLocale } from '@/i18n/locale';
import { loadMessages } from '@/i18n/messages';
import { formatDay } from '@/lib/dates';
import { currencyLabel, formatAmount } from '@/lib/money';
import { localName } from '@/lib/text';
import { contactOf } from '../customers/queries';
import { quotationById } from './service';

export const emailQuotation = defineJob({
  type: 'quotations.send',
  maxAttempts: 6,
  payload: z.object({ quotationId: z.uuid() }),
  async run({ payload, orgId }) {
    const { org, quotation, to, document } = await withContext(
      { system: true, orgId: orgId! },
      async (tx) => {
        const row = await quotationById(tx, payload.quotationId);
        return {
          org: (await tx.select().from(organisations).where(eq(organisations.id, orgId!)))[0],
          quotation: row,
          to: row && (await contactOf(tx, row)).email,
          document: await renderSource(tx, orgId!, 'quotation', payload.quotationId, { inlineFonts: true, shared: true })
        };
      },
      { snapshot: true }
    );
    // No document: somebody edited the quotation meanwhile, and the new version has not been sent.
    if (!quotation || !to || !document) return;
    const locale = isLocale(org.defaultLocale) ? org.defaultLocale : 'ar';
    const t = createTranslator({ locale, messages: await loadMessages(locale), namespace: 'quotations.message' });
    const values = {
      customer: localName(quotation.buyer, locale),
      org: localName(org, locale),
      number: quotation.number!,
      amount: `${formatAmount(quotation.total, quotation.currency)} ${currencyLabel(quotation.currency, locale)}`,
      validUntil: formatDay(quotation.validUntil)
    };
    await emailSender().send({
      to,
      subject: t('subject', values),
      ...emailLayout({
        locale,
        title: t('title', values),
        body: t('body', values),
        action: { label: t('open'), url: shareLink({ orgId: orgId!, type: 'quotation', id: quotation.id }) }
      }),
      attachments: [{ filename: `${quotation.number}.pdf`, content: Buffer.from(await htmlToPdf(document.html)), contentType: 'application/pdf' }]
    });
  }
});
