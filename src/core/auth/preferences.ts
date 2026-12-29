'use server';

import { eq } from 'drizzle-orm';
import { cookies } from 'next/headers';
import { isLocale, LOCALE_COOKIE } from '@/i18n/locale';
import { z } from '@/lib/validation';
import { definePublicAction } from '../context/define-action';
import { getSession } from '../context/context';
import { rawDb } from '../db/client';
import { users } from './schema';

const save = definePublicAction({ because: 'sets a language cookie and nothing else for visitors', input: z.string() }, async (locale) => {
  if (!isLocale(locale)) return;
  (await cookies()).set(LOCALE_COOKIE, locale, { path: '/', maxAge: 60 * 60 * 24 * 365, sameSite: 'lax' });
  // Remembered on the account too, for the language of e-mails.
  const session = await getSession();
  if (session) await rawDb().update(users).set({ locale }).where(eq(users.id, session.user.id));
});

export async function setLocale(locale: string) {
  await save(locale);
}
