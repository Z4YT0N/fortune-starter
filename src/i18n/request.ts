import { cookies } from 'next/headers';
import { getRequestConfig } from 'next-intl/server';
import { appConfig } from '@/config/app';
import { defaultLocale, isLocale, LOCALE_COOKIE } from './locale';
import { loadMessages } from './messages';

/** The language comes from a cookie, not from the address: a shared link opens in the reader's language. */
export default getRequestConfig(async () => {
  const chosen = (await cookies()).get(LOCALE_COOKIE)?.value;
  const locale = isLocale(chosen) ? chosen : defaultLocale;
  return { locale, messages: await loadMessages(locale), timeZone: appConfig.defaults.timezone };
});
