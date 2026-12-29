import { getTranslations } from 'next-intl/server';
import { PasswordForm, ProfileForm } from '@/components/account/forms';
import { Sessions } from '@/components/account/sessions';
import { TwoFactor } from '@/components/account/two-factor';
import { PageHeader } from '@/components/page';
import { definePage } from '@/core/context/define-page';
import { listSessions } from '@/core/auth/sessions';
import { localName } from '@/lib/text';

export default definePage({ permission: null }, async ({ ctx }) => {
  const t = await getTranslations('account');
  const sessions = await listSessions(ctx);
  return (
    <>
      <PageHeader title={t('title')} />
      <div className='max-w-3xl space-y-4'>
        <ProfileForm name={ctx.user.name} email={ctx.user.email} role={localName({ name: ctx.member.roleName, nameEn: ctx.member.roleNameEn }, ctx.locale)} />
        <PasswordForm />
        <TwoFactor enabled={ctx.user.twoFactorEnabled} />
        <Sessions sessions={sessions} timeZone={ctx.org.timezone} />
      </div>
    </>
  );
});
