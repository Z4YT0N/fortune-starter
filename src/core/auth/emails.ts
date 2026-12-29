import 'server-only';
import { createTranslator } from 'next-intl';
import { appConfig, type Locale } from '@/config/app';
import { loadMessages } from '@/i18n/messages';
import { emailLayout } from '../integrations/email/layout';
import { emailSender } from '../integrations/email';

type AuthEmail = 'verify' | 'reset' | 'invite' | 'passwordChanged';

/**
 * Account e-mails contain sign-in secrets, so they are sent straight away and never pass through the jobs
 * table, where an administrator could read them.
 */
export async function sendAuthEmail(kind: AuthEmail, to: { email: string; name: string }, options: { url?: string; locale: Locale; org?: string }) {
  const { locale, url } = options;
  const t = createTranslator({ locale, messages: await loadMessages(locale), namespace: `emails.${kind}` });
  const values = { name: to.name, app: options.org ?? (locale === 'ar' ? appConfig.name : appConfig.nameEn) };
  const message = emailLayout({
    locale,
    title: t('title', values),
    body: t('body', values),
    action: url ? { label: t('action'), url } : undefined,
    note: t('note')
  });
  await emailSender().send({ to: to.email, subject: t('subject', values), ...message });
}
