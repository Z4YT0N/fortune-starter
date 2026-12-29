import { redirect } from 'next/navigation';
import { SignInForm } from '@/core/auth/forms';
import { getContext } from '@/core/context/context';
import { definePublicPage } from '@/core/context/define-page';
import { safeNext } from '@/lib/safe-next';

export default definePublicPage({ because: 'this is where people sign in' }, async ({ search }) => {
  if (await getContext()) redirect(safeNext(search.next));
  return <SignInForm next={search.next ?? '/'} defaultEmail={search.email} />;
});
