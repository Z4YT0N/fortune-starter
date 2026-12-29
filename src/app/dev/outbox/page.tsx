import { getTranslations } from 'next-intl/server';
import { notFound } from 'next/navigation';
import { DateTime, Ltr, Name } from '@/components/values';
import { appConfig } from '@/config/app';
import { definePublicPage } from '@/core/context/define-page';
import { readLocalMessages } from '@/core/integrations/local-outbox';

/** Messages contain sign-in links, so this page exists on a developer's machine and nowhere else. */
export default definePublicPage({ because: 'it answers in development only' }, async () => {
  if (process.env.NODE_ENV !== 'development') notFound();
  const [t, messages] = await Promise.all([getTranslations('dev'), readLocalMessages()]);
  return (
    <main className='mx-auto max-w-3xl p-6'>
      <h1 className='text-2xl font-semibold'>{t('outbox')}</h1>
      <p className='mb-4 text-muted-foreground'>{t('outboxText')}</p>
      {messages.length === 0 && <p>{t('empty')}</p>}
      <div className='space-y-3'>
        {messages.map((message) => (
          <details key={message.id} className='rounded-lg border bg-card'>
            <summary className='cursor-pointer px-4 py-2.5'>
              <Name className='font-medium'>{message.subject ?? message.channel}</Name>
              <span className='ms-3 text-sm text-muted-foreground'>
                <Ltr>{message.to}</Ltr> <DateTime value={message.sentAt} timeZone={appConfig.defaults.timezone} />
              </span>
            </summary>
            <div className='border-t p-4'>
              <pre dir='auto' className='font-sans whitespace-pre-wrap'>
                {message.text.split(/(https?:\/\/\S+)/).map((part, index) =>
                  part.startsWith('http') ? (
                    <a key={index} href={part} className='break-all text-primary underline'>
                      {part}
                    </a>
                  ) : (
                    part
                  )
                )}
              </pre>
              {message.attachments?.map((file) => (
                <p key={file.filename} className='mt-2 text-sm text-muted-foreground'>
                  <Ltr>
                    {file.filename} ({Math.ceil(file.size / 1024)} KB)
                  </Ltr>
                </p>
              ))}
            </div>
          </details>
        ))}
      </div>
    </main>
  );
});
