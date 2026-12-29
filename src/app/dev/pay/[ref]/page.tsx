import { getLocale, getTranslations } from 'next-intl/server';
import { notFound, redirect } from 'next/navigation';
import { Button } from '@/components/ui/button';
import { env } from '@/config/env';
import { definePublicPage } from '@/core/context/define-page';
import { payLocalPage, readLocalPage } from '@/core/integrations/payments/local';
import { currencyLabel, formatAmount } from '@/lib/money';
import { isId } from '@/lib/validation';

/** The pretend payment page of the local payment driver. */
export default definePublicPage({ because: 'customers pay without an account; the reference cannot be guessed' }, async ({ params }) => {
  if (env().PAYMENTS_DRIVER !== 'local' || !isId(params.ref)) notFound();
  const page = await readLocalPage(params.ref);
  if (!page) notFound();
  const [t, locale] = await Promise.all([getTranslations('dev'), getLocale()]);

  async function pay() {
    'use server';
    const paid = env().PAYMENTS_DRIVER === 'local' ? await payLocalPage(params.ref) : null;
    if (!paid) return;
    // A real gateway would call this address too.
    await fetch(paid.notifyUrl, { method: 'POST' });
    redirect(paid.returnUrl);
  }

  return (
    <main className='grid min-h-svh place-items-center p-6'>
      <div className='w-full max-w-sm rounded-lg border bg-card p-6'>
        <h1 className='text-xl font-semibold'>{t('payTitle')}</h1>
        <p className='mt-1 text-muted-foreground'>{page.description}</p>
        {page.state === 'open' ? (
          <form action={pay} className='mt-6'>
            <Button type='submit' size='lg' className='w-full'>
              {t('pay', { amount: `${formatAmount(page.amount, page.currency)} ${currencyLabel(page.currency, locale)}` })}
            </Button>
          </form>
        ) : (
          <p className='mt-6 font-medium'>{t(page.state === 'paid' ? 'paid' : 'closed')}</p>
        )}
        <p className='mt-4 text-sm text-muted-foreground'>{t('payText')}</p>
      </div>
    </main>
  );
});
