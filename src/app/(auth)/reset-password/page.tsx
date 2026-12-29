import { redirect } from 'next/navigation';
import { ResetPasswordForm } from '@/core/auth/forms';
import { definePublicPage } from '@/core/context/define-page';

export default definePublicPage({ because: 'the token in the link is checked when the form is sent' }, ({ search }) =>
  search.token ? <ResetPasswordForm token={search.token} /> : redirect('/forgot-password')
);
