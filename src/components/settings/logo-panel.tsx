'use client';

import { useTranslations } from 'next-intl';
import { Panel } from '@/components/page';
import { LoadingButton } from '@/components/ui/loading-button';
import { UploadButton } from '@/components/upload-button';
import { deleteFile } from '@/core/files/actions';
import { IMAGE_TYPES } from '@/core/files/kinds';
import { useAction } from '@/hooks/use-action';

export function LogoPanel({ orgId, logoFileId }: { orgId: string; logoFileId: string | null }) {
  const t = useTranslations('settings');
  const common = useTranslations('common');
  const remove = useAction(deleteFile, { done: common('deleted') });
  return (
    <Panel title={t('logo')}>
      <div className='flex flex-wrap items-center gap-4'>
        {/* White in both themes: this is how it prints. */}
        <div className='grid h-20 w-44 place-items-center rounded-md border bg-white p-2'>
          {logoFileId ? (
            // A private file: the image optimiser has no right to read it.
            // oxlint-disable-next-line nextjs/no-img-element
            <img src={`/api/files/${logoFileId}`} alt={t('logo')} className='max-h-full max-w-full object-contain' />
          ) : (
            <span className='text-sm text-neutral-500'>{common('none')}</span>
          )}
        </div>
        <div className='space-y-2'>
          <p className='text-sm text-muted-foreground'>{t('logoHint')}</p>
          <div className='flex gap-2'>
            <UploadButton scope='organisation' entityId={orgId} accept={IMAGE_TYPES} done={common('saved')}>
              {t('uploadLogo')}
            </UploadButton>
            {logoFileId && (
              <LoadingButton variant='ghost' size='sm' loading={remove.pending} disabled={remove.pending} onClick={() => remove.run({ id: logoFileId })}>
                {t('removeLogo')}
              </LoadingButton>
            )}
          </div>
        </div>
      </div>
    </Panel>
  );
}
