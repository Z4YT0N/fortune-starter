import 'server-only';
import { desc, eq } from 'drizzle-orm';
import { withOrg } from '@/core/context/context';
import { matches } from '@/core/lists/define-list';
import type { JobDefinition } from '@/core/jobs/jobs';
import { readSettings } from '@/core/settings/settings';
import { formatAmount } from '@/lib/money';
import { localName } from '@/lib/text';
import type { ModuleServer } from '../types';
import { QuotationSettingsForm } from './components/settings-form';
import { quotationDocument } from './document';
import { emailQuotation } from './jobs';
import { quotationsList } from './list';
import { quotations } from './schema';
import { quotationSettings } from './settings';

export default {
  lists: [quotationsList],
  documents: { quotation: quotationDocument },
  numbering: [{ kind: 'quotation', prefix: 'QUO-' }],
  jobs: [emailQuotation as JobDefinition],
  fileScopes: {
    quotations: async (tx, id) => (await tx.select({ id: quotations.id }).from(quotations).where(eq(quotations.id, id))).length > 0
  },
  search: [
    {
      group: 'quotations.nav',
      permission: 'quotations.read',
      find: async (tx, q, ctx) => {
        const rows = await tx.select().from(quotations).where(matches(quotations.searchText, q)).orderBy(desc(quotations.seq)).limit(5);
        return rows.map((row) => ({
          id: row.id,
          title: `${row.number} ${localName(row.buyer, ctx.locale)}`,
          subtitle: formatAmount(row.total, row.currency),
          href: `/quotations/${row.id}`
        }));
      }
    }
  ],
  settings: [
    {
      key: 'quotations',
      label: 'quotations.settings.title',
      render: async ({ ctx }) => <QuotationSettingsForm values={await withOrg(ctx, (tx) => readSettings(tx, ctx.org.id, quotationSettings))} />
    }
  ]
} satisfies ModuleServer;
