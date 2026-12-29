import { getTranslations } from 'next-intl/server';
import type { ReactNode } from 'react';
import { SubNav } from '@/components/sub-nav';
import { requireContext } from '@/core/context/define-page';
import { moduleServers } from '@/modules/server';

export default async function SettingsLayout({ children }: { children: ReactNode }) {
  const ctx = await requireContext();
  if (!ctx.can('settings.manage')) return children;
  const t = await getTranslations();
  const sections = moduleServers.flatMap((module) => module.settings ?? []);
  return (
    <>
      <SubNav
        label={t('settings.title')}
        items={[
          { href: '/settings/organisation', label: t('settings.organisation') },
          { href: '/settings/documents', label: t('settings.documents') },
          { href: '/settings/taxes', label: t('settings.taxes') },
          ...sections.map((section) => ({ href: `/settings/${section.key}`, label: t(section.label as 'settings.title') }))
        ]}
      />
      <div className='max-w-4xl space-y-4'>{children}</div>
    </>
  );
}
