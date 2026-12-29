import { getTranslations } from 'next-intl/server';
import { PageHeader } from '@/components/page';
import { definePage } from '@/core/context/define-page';
import { loadList } from '@/core/lists/define-list';
import { listViews } from '@/core/saved-views/queries';
import { PaymentsTable } from '@/modules/invoicing/components/payments-table';
import { paymentsList } from '@/modules/invoicing/list';

export default definePage({ permission: 'invoices.read' }, async ({ ctx, search }) => {
  const [t, data, views] = await Promise.all([getTranslations('invoicing'), loadList(ctx, paymentsList, search), listViews(ctx, 'payments')]);
  return (
    <>
      <PageHeader title={t('paymentsTitle')} />
      <PaymentsTable data={data} views={views} />
    </>
  );
});
