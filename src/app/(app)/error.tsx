'use client';

import { useTranslations } from 'next-intl';
import { EmptyState, ErrorIcon } from '@/components/states';
import { Button } from '@/components/ui/button';

export default function ErrorPage({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  const t = useTranslations('states');
  return (
    <EmptyState icon={ErrorIcon} title={t('error.title')} text={t('error.text')} className='min-h-[60svh]'>
      <Button variant='outline' onClick={reset}>
        {t('error.retry')}
      </Button>
      {error.digest && (
        <p className='w-full text-xs text-muted-foreground'>
          {t('error.code')} <bdi dir='ltr'>{error.digest}</bdi>
        </p>
      )}
    </EmptyState>
  );
}
