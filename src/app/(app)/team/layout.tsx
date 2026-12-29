import { getTranslations } from 'next-intl/server';
import type { ReactNode } from 'react';
import { SubNav } from '@/components/sub-nav';

export default async function TeamLayout({ children }: { children: ReactNode }) {
  const t = await getTranslations('team');
  return (
    <>
      <SubNav
        label={t('title')}
        items={[
          { href: '/team', label: t('members') },
          { href: '/team/roles', label: t('roles') }
        ]}
      />
      {children}
    </>
  );
}
