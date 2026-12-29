'use client';

import { useTranslations } from 'next-intl';
import { Panel } from '@/components/page';
import { LoadingButton } from '@/components/ui/loading-button';
import { DateTime, Ltr } from '@/components/values';
import { revokeOtherSessions, revokeSession } from '@/core/auth/account';
import { useAction } from '@/hooks/use-action';

type Session = { id: string; device: string | null; ipAddress: string | null; updatedAt: Date; current: boolean };

export function Sessions({ sessions, timeZone }: { sessions: Session[]; timeZone: string }) {
  const t = useTranslations('account.sessions');
  const one = useAction(revokeSession, { done: t('revoked') });
  const others = useAction(revokeOtherSessions, { done: t('revoked') });
  return (
    <Panel
      flush
      title={t('title')}
      actions={
        sessions.length > 1 && (
          <LoadingButton variant='outline' size='sm' loading={others.pending} disabled={others.pending} onClick={() => others.run({})}>
            {t('revokeOthers')}
          </LoadingButton>
        )
      }
    >
      <ul>
        {sessions.map((session) => (
          <li key={session.id} className='flex min-h-13 items-center gap-4 border-b px-4 py-2 last:border-0'>
            <div className='min-w-0 flex-1'>
              <p className='font-medium'>{session.device ? <Ltr>{session.device}</Ltr> : t('unknown')}</p>
              <p className='text-sm text-muted-foreground'>
                {t('lastActive')} <DateTime value={session.updatedAt} timeZone={timeZone} />
                {session.ipAddress && <Ltr className='ms-3'>{session.ipAddress}</Ltr>}
              </p>
            </div>
            {session.current ? (
              <span className='text-sm text-muted-foreground'>{t('current')}</span>
            ) : (
              <LoadingButton variant='ghost' size='sm' loading={one.pending} disabled={one.pending} onClick={() => one.run({ id: session.id })}>
                {t('revoke')}
              </LoadingButton>
            )}
          </li>
        ))}
      </ul>
    </Panel>
  );
}
