import { redirect } from 'next/navigation';
import { getContext } from '@/core/context/context';
import { SignInForm } from '@/core/auth/forms';

export default async function SignInPage({ searchParams }: { searchParams: Promise<{ next?: string; email?: string }> }) {
  const { next, email } = await searchParams;
  if (await getContext()) redirect('/');
  return <SignInForm next={next ?? '/'} defaultEmail={email} />;
}
