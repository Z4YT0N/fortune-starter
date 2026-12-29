import { getTranslations } from 'next-intl/server';
import { notFound } from 'next/navigation';
import { PageHeader } from '@/components/page';
import { withOrg } from '@/core/context/context';
import { definePage } from '@/core/context/define-page';
import { localName } from '@/lib/text';
import { isId } from '@/lib/validation';
import { CustomerForm } from '@/modules/customers/components/customer-form';
import { customerById } from '@/modules/customers/queries';

export default definePage({ permission: 'customers.write' }, async ({ ctx, params }) => {
  const t = await getTranslations('customers');
  const customer = isId(params.id) ? await withOrg(ctx, (tx) => customerById(tx, params.id)) : null;
  if (!customer) notFound();
  return (
    <>
      <PageHeader title={t('edit')} back={{ href: `/customers/${customer.id}`, label: localName(customer, ctx.locale) }} />
      <CustomerForm customer={customer} />
    </>
  );
});
