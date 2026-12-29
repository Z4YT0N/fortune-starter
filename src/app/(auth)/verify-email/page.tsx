import { redirect } from 'next/navigation';
import { VerifyEmail } from '@/core/auth/forms';
import { definePublicPage } from '@/core/context/define-page';

export default definePublicPage({ because: 'the token in the link is checked by the auth library' }, ({ search }) =>
  search.token ? <VerifyEmail token={search.token} /> : redirect('/sign-in')
);
