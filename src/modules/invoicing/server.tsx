import 'server-only';
import { eq, isNotNull, and, desc } from 'drizzle-orm';
import { withOrg } from '@/core/context/context';
import { matches } from '@/core/lists/define-list';
import { readSettings } from '@/core/settings/settings';
import { formatAmount } from '@/lib/money';
import { localName } from '@/lib/text';
import type { ModuleServer } from '../types';
import { CustomerAccount, LatestInvoices, ReceivablesOverview } from './components/overview';
import { InvoicingSettingsForm } from './components/settings-form';
import { invoiceDocument, receiptDocument } from './documents';
import { invoicingJobs, invoicingSchedules } from './jobs';
import { invoicesList, paymentsList } from './list';
import { invoices } from './schema';
import { invoicingSettings } from './settings';

export default {
  lists: [invoicesList, paymentsList],
  documents: { invoice: invoiceDocument, receipt: receiptDocument },
  numbering: [
    { kind: 'invoice', prefix: 'INV-' },
    { kind: 'credit_note', prefix: 'CN-' },
    { kind: 'receipt', prefix: 'RV-' }
  ],
  jobs: invoicingJobs,
  schedules: invoicingSchedules,
  search: [
    {
      group: 'invoicing.nav',
      permission: 'invoices.read',
      find: async (tx, q, ctx) => {
        const rows = await tx
          .select({ id: invoices.id, number: invoices.number, buyer: invoices.buyer, total: invoices.total, currency: invoices.currency })
          .from(invoices)
          .where(and(isNotNull(invoices.number), matches(invoices.searchText, q)))
          .orderBy(desc(invoices.issueSeq))
          .limit(5);
        return rows.map((row) => ({
          id: row.id,
          title: `${row.number} ${localName(row.buyer, ctx.locale)}`,
          subtitle: formatAmount(row.total, row.currency),
          href: `/invoices/${row.id}`
        }));
      }
    }
  ],
  fileScopes: {
    invoices: async (tx, id) => (await tx.select({ id: invoices.id }).from(invoices).where(eq(invoices.id, id))).length > 0
  },
  overview: [
    { key: 'receivables', permission: 'invoices.read', order: 10, render: ReceivablesOverview },
    { key: 'latest', permission: 'invoices.read', order: 30, render: LatestInvoices }
  ],
  customerPanels: [{ key: 'account', permission: 'invoices.read', render: CustomerAccount }],
  settings: [
    {
      key: 'invoicing',
      label: 'invoicing.settings.title',
      render: async ({ ctx }) => <InvoicingSettingsForm values={await withOrg(ctx, (tx) => readSettings(tx, ctx.org.id, invoicingSettings))} />
    }
  ]
} satisfies ModuleServer;
