import { appConfig, type Locale } from '@/config/app';

export const LOCALE_COOKIE = 'locale';
export const defaultLocale: Locale = appConfig.locales[0];
export const isLocale = (value: unknown): value is Locale => appConfig.locales.includes(value as Locale);
export const directionOf = (locale: string) => (locale === 'ar' ? 'rtl' : 'ltr');
