'use client';

import { useTranslations } from 'next-intl';
import { useRef, useState, type ReactNode } from 'react';
import { toast } from 'sonner';
import { LoadingButton } from '@/components/ui/loading-button';
import { finishUpload, startUpload } from '@/core/files/actions';
import { MAX_FILE_SIZE } from '@/core/files/kinds';
import { useErrorText } from '@/hooks/use-action';

/** Reserves the file, sends the content to where the server says, then asks the server to check it. */
export function UploadButton({
  scope,
  entityId,
  accept,
  done,
  title,
  children
}: {
  scope: string;
  entityId: string;
  accept: string[];
  done: string;
  title?: string;
  children: ReactNode;
}) {
  const t = useTranslations('files');
  const errorText = useErrorText();
  const input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);

  async function upload(file: File) {
    if (!accept.includes(file.type)) return toast.error(errorText({ error: 'file_type' }));
    if (file.size > MAX_FILE_SIZE) return toast.error(errorText({ error: 'file_size' }));
    setBusy(true);
    try {
      const reserved = await startUpload({ scope, entityId, name: file.name, mimeType: file.type, size: file.size });
      if (!reserved.ok) return toast.error(errorText(reserved));
      const response = await fetch(reserved.data.url, { method: 'PUT', body: file, headers: { 'content-type': file.type } });
      if (!response.ok) return toast.error(errorText({ error: 'upload_failed' }));
      const finished = await finishUpload({ id: reserved.data.id });
      if (!finished.ok) return toast.error(errorText(finished));
      toast.success(done);
    } catch {
      toast.error(errorText({ error: 'upload_failed' }));
    } finally {
      setBusy(false);
      if (input.current) input.current.value = '';
    }
  }

  return (
    <>
      <LoadingButton
        type='button'
        variant='outline'
        size='sm'
        loading={busy}
        disabled={busy}
        title={title}
        onClick={() => input.current?.click()}
        aria-label={busy ? t('uploading') : undefined}
      >
        {children}
      </LoadingButton>
      <input
        ref={input}
        type='file'
        hidden
        accept={accept.join(',')}
        onChange={(event) => {
          const file = event.target.files?.[0];
          if (file) void upload(file);
        }}
      />
    </>
  );
}
