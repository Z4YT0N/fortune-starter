'use client';

import { IconCheck, IconDeviceDesktop, IconLanguage, IconLogout, IconMoon, IconPlus, IconSun, IconUserCircle } from '@tabler/icons-react';
import { useLocale, useTranslations } from 'next-intl';
import { useTheme } from 'next-themes';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useTransition } from 'react';
import { Button } from '@/components/ui/button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger
} from '@/components/ui/dropdown-menu';
import { appConfig } from '@/config/app';
import { authClient } from '@/core/auth/client';
import { setLocale } from '@/core/auth/preferences';
import { switchOrganisation } from '@/core/organisations/actions';
import { useAction } from '@/hooks/use-action';
import { localName } from '@/lib/text';

type Org = { id: string; name: string; nameEn: string | null };

export function UserMenu({ user, orgs, orgId, canCreateOrg }: { user: { name: string; email: string }; orgs: Org[]; orgId: string; canCreateOrg: boolean }) {
  const t = useTranslations('shell');
  const locale = useLocale();
  const router = useRouter();
  const { theme, setTheme } = useTheme();
  const [, start] = useTransition();
  const { run: switchTo } = useAction(switchOrganisation, { onSuccess: () => router.push('/') });
  const others = appConfig.locales.filter((item) => item !== locale);

  const signOut = () =>
    start(async () => {
      await authClient.signOut();
      // A full load: nothing of the previous person's pages may stay in memory.
      window.location.assign('/sign-in');
    });

  return (
    <DropdownMenu>
      <DropdownMenuTrigger render={<Button variant='ghost' className='h-9 gap-2 px-1.5' aria-label={t('account')} />}>
        <span className='grid size-7 place-items-center rounded-full bg-accent text-sm font-semibold'>{[...user.name][0]}</span>
        <span className='hidden max-w-36 truncate md:inline'>{user.name}</span>
      </DropdownMenuTrigger>
      <DropdownMenuContent align='end' className='w-60'>
        <DropdownMenuGroup>
          <DropdownMenuLabel>
            <span className='block truncate text-base text-foreground'>{user.name}</span>
            <bdi dir='ltr' className='block truncate text-start font-normal'>
              {user.email}
            </bdi>
          </DropdownMenuLabel>
        </DropdownMenuGroup>
        <DropdownMenuSeparator />
        {(orgs.length > 1 || canCreateOrg) && (
          <>
            <DropdownMenuGroup>
              <DropdownMenuLabel>{t('organisations')}</DropdownMenuLabel>
              {orgs.map((org) => (
                <DropdownMenuItem key={org.id} onClick={() => org.id !== orgId && switchTo({ id: org.id })}>
                  <span className='flex-1 truncate'>{localName(org, locale)}</span>
                  {org.id === orgId && <IconCheck />}
                </DropdownMenuItem>
              ))}
              {canCreateOrg && (
                <DropdownMenuItem render={<Link href='/organisations/new' />}>
                  <IconPlus />
                  {t('newOrganisation')}
                </DropdownMenuItem>
              )}
            </DropdownMenuGroup>
            <DropdownMenuSeparator />
          </>
        )}
        <DropdownMenuItem render={<Link href='/account' />}>
          <IconUserCircle />
          {t('myAccount')}
        </DropdownMenuItem>
        {others.map((other) => (
          <DropdownMenuItem key={other} onClick={() => start(async () => void (await setLocale(other)))} lang={other}>
            <IconLanguage />
            {other === 'ar' ? 'العربية' : 'English'}
          </DropdownMenuItem>
        ))}
        <DropdownMenuSeparator />
        <DropdownMenuGroup>
          <DropdownMenuLabel>{t('theme')}</DropdownMenuLabel>
          {(
            [
              ['light', IconSun],
              ['dark', IconMoon],
              ['system', IconDeviceDesktop]
            ] as const
          ).map(([value, Icon]) => (
            <DropdownMenuItem key={value} onClick={() => setTheme(value)} closeOnClick={false}>
              <Icon />
              <span className='flex-1'>{t(`themes.${value}`)}</span>
              {theme === value && <IconCheck />}
            </DropdownMenuItem>
          ))}
        </DropdownMenuGroup>
        <DropdownMenuSeparator />
        <DropdownMenuItem onClick={signOut}>
          <IconLogout className='rtl:rotate-180' />
          {t('signOut')}
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
