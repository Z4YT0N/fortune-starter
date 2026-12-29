import { IconPencil } from '@tabler/icons-react';
import { getTranslations } from 'next-intl/server';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { Fragment } from 'react';
import { Attachments } from '@/components/attachments';
import { Facts, PageHeader, Panel } from '@/components/page';
import { buttonVariants } from '@/components/ui/button';
import { Ltr, Name } from '@/components/values';
import { withOrg } from '@/core/context/context';
import { definePage } from '@/core/context/define-page';
import { filesOf } from '@/core/files/files';
import { localName } from '@/lib/text';
import { isId } from '@/lib/validation';
import { ArchiveButton } from '@/modules/customers/components/customers-table';
import { customerById } from '@/modules/customers/queries';
import { moduleServers } from '@/modules/server';

export default definePage({ permission: 'customers.read' }, async ({ ctx, params }) => {
  if (!isId(params.id)) notFound();
  const [t, common, fields, countries] = await Promise.all([
    getTranslations('customers'),
    getTranslations('common'),
    getTranslations('partyFields'),
    getTranslations('countries')
  ]);
  const [customer, attachments] = await withOrg(ctx, async (tx) => [await customerById(tx, params.id), await filesOf(tx, 'customers', params.id)] as const);
  if (!customer) notFound();
  const canWrite = ctx.can('customers.write');
  const panels = moduleServers.flatMap((module) => module.customerPanels ?? []).filter((panel) => ctx.can(panel.permission));
  const ltr = (value: string | null) => value && <Ltr>{value}</Ltr>;
  const address = [customer.buildingNo, customer.street, customer.district, customer.city, customer.postalCode].filter(Boolean).join(common('comma'));

  return (
    <>
      <PageHeader title={<Name>{localName(customer, ctx.locale)}</Name>} back={{ href: '/customers', label: t('title') }}>
        {canWrite && (
          <>
            <ArchiveButton ids={[customer.id]} archived={Boolean(customer.archivedAt)} />
            <Link href={`/customers/${customer.id}/edit`} className={buttonVariants({ variant: 'outline' })}>
              <IconPencil />
              {common('edit')}
            </Link>
          </>
        )}
      </PageHeader>
      {customer.archivedAt && <p className='mb-4 rounded-md bg-muted px-3 py-2 text-muted-foreground'>{t('archivedNote')}</p>}
      <div className='space-y-4'>
        {panels.map(({ key, render: Render }) => (
          <Fragment key={key}>
            <Render ctx={ctx} customerId={customer.id} />
          </Fragment>
        ))}
        <Panel>
          <Facts
            items={[
              { label: t('fields.type'), value: t(`types.${customer.type}`) },
              { label: ctx.locale === 'ar' ? t('fields.nameEn') : fields('name'), value: ctx.locale === 'ar' ? customer.nameEn : <Name>{customer.name}</Name> },
              { label: t('fields.phone'), value: ltr(customer.phone) },
              { label: t('fields.email'), value: ltr(customer.email) },
              { label: t('fields.vatNumber'), value: ltr(customer.vatNumber) },
              { label: customer.idScheme ? t(`idSchemes.${customer.idScheme as 'CRN'}`) : t('fields.idNumber'), value: ltr(customer.idNumber) },
              {
                label: t('sections.address'),
                value: address && `${address}${customer.country !== 'SA' ? `${common('comma')}${countries(customer.country as 'AE')}` : ''}`
              },
              { label: t('fields.notes'), value: customer.notes }
            ]}
          />
        </Panel>
        <Attachments scope='customers' entityId={customer.id} files={attachments} canWrite={canWrite} />
      </div>
    </>
  );
});
