'use client';

import { IconFile, IconPaperclip, IconPhoto, IconTrash } from '@tabler/icons-react';
import { useTranslations } from 'next-intl';
import { Panel } from '@/components/page';
import { ConfirmButton } from '@/components/confirm-button';
import { Ltr, Name } from '@/components/values';
import { deleteFile } from '@/core/files/actions';
import { FILE_KINDS } from '@/core/files/kinds';
import { UploadButton } from './upload-button';

type Item = { id: string; name: string; size: number; mimeType: string };

const size = (bytes: number) => (bytes < 1024 * 1024 ? `${Math.max(1, Math.round(bytes / 1024))} KB` : `${(bytes / 1024 / 1024).toFixed(1)} MB`);

/** Files of one record. Any module can show this once it lists its scope in `fileScopes`. */
export function Attachments({ scope, entityId, files, canWrite }: { scope: string; entityId: string; files: Item[]; canWrite: boolean }) {
  const t = useTranslations('files');
  const common = useTranslations('common');
  if (!files.length && !canWrite) return null;
  return (
    <Panel
      flush
      title={t('title')}
      actions={
        canWrite && (
          <UploadButton scope={scope} entityId={entityId} accept={Object.keys(FILE_KINDS)} done={t('added')} title={t('hint')}>
            <IconPaperclip />
            {t('add')}
          </UploadButton>
        )
      }
    >
      {files.length ? (
        <ul>
          {files.map((file) => (
            <li key={file.id} className='flex min-h-11 items-center gap-2.5 border-b px-4 last:border-0'>
              {file.mimeType.startsWith('image/') ? (
                <IconPhoto className='size-4 text-muted-foreground' />
              ) : (
                <IconFile className='size-4 text-muted-foreground' />
              )}
              <a href={`/api/files/${file.id}`} target='_blank' rel='noreferrer' className='min-w-0 truncate hover:underline'>
                <Name>{file.name}</Name>
              </a>
              <Ltr className='shrink-0 text-sm text-muted-foreground'>{size(file.size)}</Ltr>
              {canWrite && (
                <ConfirmButton
                  className='ms-auto'
                  variant='ghost'
                  size='icon-sm'
                  aria-label={common('delete')}
                  title={t('deleteConfirm', { name: file.name })}
                  confirm={common('delete')}
                  destructive
                  action={deleteFile}
                  input={{ id: file.id }}
                  done={common('deleted')}
                >
                  <IconTrash />
                </ConfirmButton>
              )}
            </li>
          ))}
        </ul>
      ) : (
        <p className='px-4 py-5 text-muted-foreground'>{t('empty')}</p>
      )}
    </Panel>
  );
}
