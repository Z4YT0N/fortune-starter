import type { ReactNode } from 'react';
import { Logo } from '@/components/shell/logo';
import { Menu } from '@/components/shell/menu';
import { MobileMenu } from '@/components/shell/mobile-menu';
import { Notifications } from '@/components/shell/notifications';
import { GlobalSearch } from '@/components/shell/search';
import { UserMenu } from '@/components/shell/user-menu';
import { isMultiOrg } from '@/config/app';
import { requireContext } from '@/core/context/define-page';
import { listMyOrganisations } from '@/core/organisations/queries';

export default async function AppLayout({ children }: { children: ReactNode }) {
  const ctx = await requireContext();
  const orgs = isMultiOrg() ? await listMyOrganisations(ctx) : [];
  const logo = <Logo locale={ctx.locale} />;
  return (
    <div className='flex min-h-svh'>
      <aside className='sticky top-0 hidden h-svh w-58 shrink-0 flex-col bg-menu text-menu-foreground lg:flex print:hidden'>
        <div className='flex h-14 shrink-0 items-center px-5'>{logo}</div>
        <Menu permissions={ctx.permissions} />
      </aside>
      <div className='flex min-w-0 flex-1 flex-col'>
        <header className='sticky top-0 z-30 flex h-14 items-center gap-1 border-b bg-background px-3 lg:px-6 print:hidden'>
          <MobileMenu permissions={ctx.permissions} header={logo} />
          <GlobalSearch permissions={ctx.permissions} />
          <div className='ms-auto flex items-center gap-1'>
            <Notifications timeZone={ctx.org.timezone} />
            <UserMenu
              user={{ name: ctx.user.name, email: ctx.user.email }}
              orgs={orgs}
              orgId={ctx.org.id}
              canCreateOrg={isMultiOrg() && ctx.member.isOwner}
            />
          </div>
        </header>
        <main className='mx-auto w-full max-w-7xl flex-1 px-3 py-5 sm:px-4 lg:px-6'>{children}</main>
      </div>
    </div>
  );
}
