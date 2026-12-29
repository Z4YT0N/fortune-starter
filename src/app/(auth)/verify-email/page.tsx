import { redirect } from 'next/navigation';
import { VerifyEmail } from '@/core/auth/forms';

export default async function VerifyEmailPage({ searchParams }: { searchParams: Promise<{ token?: string }> }) {
  const { token } = await searchParams;
  return token ? <VerifyEmail token={token} /> : redirect('/sign-in');
}
