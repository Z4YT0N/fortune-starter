import { redirect } from 'next/navigation';
import { ResetPasswordForm } from '@/core/auth/forms';

export default async function ResetPasswordPage({ searchParams }: { searchParams: Promise<{ token?: string }> }) {
  const { token } = await searchParams;
  return token ? <ResetPasswordForm token={token} /> : redirect('/forgot-password');
}
