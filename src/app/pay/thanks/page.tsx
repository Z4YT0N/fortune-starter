import { getTranslations } from 'next-intl/server';
import { definePublicPage } from '@/core/context/define-page';

/** Where the payment page returns the customer. It promises nothing: only the gateway knows the result. */
export default definePublicPage({ because: 'it is a fixed text for customers' }, async () => {
  const t = await getTranslations('pay');
  return (
    <main className='grid min-h-svh place-items-center p-6 text-center'>
      <div className='max-w-sm'>
        <h1 className='text-2xl font-semibold'>{t('thanksTitle')}</h1>
        <p className='mt-2 text-muted-foreground'>{t('thanksText')}</p>
      </div>
    </main>
  );
});
