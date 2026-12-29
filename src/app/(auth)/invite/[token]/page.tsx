import { getLocale, getTranslations } from 'next-intl/server';
import Link from 'next/link';
import { buttonVariants } from '@/components/ui/button';
import { AcceptInvitationForm, JoinButton } from '@/core/auth/forms';
import { getSession } from '@/core/context/context';
import { definePublicPage } from '@/core/context/define-page';
import { previewInvitation } from '@/core/organisations/invitations';
import { localName } from '@/lib/text';

export default definePublicPage({ because: 'the page shows only what the holder of an unguessable token may see' }, async ({ params }) => {
  const { token } = params;
  const [t, locale, invitation, session] = await Promise.all([getTranslations('auth'), getLocale(), previewInvitation(token), getSession()]);
  if (!invitation) {
    return (
      <>
        <h1 className='text-2xl font-semibold'>{t('invite.invalidTitle')}</h1>
        <p className='mt-1 text-muted-foreground'>{t('invite.invalidText')}</p>
      </>
    );
  }
  const org = localName({ name: invitation.org_name, nameEn: invitation.org_name_en }, locale);
  if (!invitation.has_account) return <AcceptInvitationForm token={token} invitation={{ ...invitation, org }} />;
  if (session?.user.email === invitation.email) return <JoinButton token={token} org={org} />;
  const signIn = `/sign-in?next=${encodeURIComponent(`/invite/${token}`)}&email=${encodeURIComponent(invitation.email)}`;
  return (
    <>
      <h1 className='text-2xl font-semibold'>{t('invite.title', { org })}</h1>
      <p className='mt-1 mb-6 text-muted-foreground'>{t('invite.signInText')}</p>
      <Link href={signIn} className={buttonVariants({ size: 'lg', className: 'w-full' })}>
        {t('signIn.submit')}
      </Link>
    </>
  );
});
