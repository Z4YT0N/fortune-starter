import { getTranslations } from 'next-intl/server';
import { PageHeader } from '@/components/page';
import { definePage } from '@/core/context/define-page';
import { CustomerForm } from '@/modules/customers/components/customer-form';

export default definePage({ permission: 'customers.write' }, async () => {
  const t = await getTranslations('customers');
  return (
    <>
      <PageHeader title={t('new')} back={{ href: '/customers', label: t('title') }} />
      <CustomerForm />
    </>
  );
});
