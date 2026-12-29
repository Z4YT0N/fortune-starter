import { IconFileOff, IconInbox, IconLock, IconMoodSad } from '@tabler/icons-react';
import { useTranslations } from 'next-intl';
import Link from 'next/link';
import type { ReactNode } from 'react';
import { buttonVariants } from '@/components/ui/button';
import { cn } from '@/lib/utils';

/** Nothing to show, and what to do about it. */
export function EmptyState({
  title,
  text,
  children,
  icon: Icon = IconInbox,
  className
}: {
  title: string;
  text?: string;
  children?: ReactNode;
  icon?: typeof IconInbox;
  className?: string;
}) {
  return (
    <div className={cn('flex flex-col items-center justify-center gap-1 px-6 py-14 text-center', className)}>
      <Icon className='mb-2 size-8 text-muted-foreground/70' stroke={1.25} />
      <h2 className='text-lg font-semibold'>{title}</h2>
      {text && <p className='max-w-sm text-muted-foreground'>{text}</p>}
      {children && <div className='mt-4 flex flex-wrap justify-center gap-2'>{children}</div>}
    </div>
  );
}

function PageState({ code, icon }: { code: 'noPermission' | 'notFound'; icon: typeof IconInbox }) {
  const t = useTranslations('states');
  return (
    <EmptyState icon={icon} title={t(`${code}.title`)} text={t(`${code}.text`)} className='min-h-[60svh]'>
      <Link href='/' className={buttonVariants({ variant: 'outline' })}>
        {t('home')}
      </Link>
    </EmptyState>
  );
}

export const NoPermission = () => <PageState code='noPermission' icon={IconLock} />;
export const NotFound = () => <PageState code='notFound' icon={IconFileOff} />;
export const ErrorIcon = IconMoodSad;
