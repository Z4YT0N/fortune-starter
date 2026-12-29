import { getTranslations } from 'next-intl/server';
import { notFound } from 'next/navigation';
import { NewOrganisationForm } from '@/components/settings/new-organisation-form';
import { PageHeader, Panel } from '@/components/page';
import { isMultiOrg } from '@/config/app';
import { definePage } from '@/core/context/define-page';

/** Exists only in multi-organisation mode, for owners. The action checks both again. */
export default definePage({ permission: null }, async ({ ctx }) => {
  if (!isMultiOrg() || !ctx.member.isOwner) notFound();
  const t = await getTranslations('organisations');
  return (
    <div className='max-w-xl'>
      <PageHeader title={t('newTitle')} />
      <Panel>
        <NewOrganisationForm />
      </Panel>
    </div>
  );
});
