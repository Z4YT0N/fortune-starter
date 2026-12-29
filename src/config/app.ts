export type Locale = 'ar' | 'en';
type AppConfig = {
  name: string;
  nameEn: string;
  organisations: 'single' | 'multi';
  locales: Locale[];
  defaults: { currency: string; timezone: string; country: string };
};

/**
 * Project configuration. `pnpm kit init` writes this file; edit it by hand afterwards.
 * Nothing secret goes here: secrets are environment variables (see `src/config/env.ts`).
 */
export const appConfig: AppConfig = {
  name: 'منصة الأعمال',
  nameEn: 'Business Platform',
  /**
   * `single`: one company uses the system and no screen mentions organisations.
   * `multi`: people can belong to several organisations and switch between them.
   */
  organisations: 'single',
  /** The first language is the default. Remove one to hide the language switch. */
  locales: ['ar', 'en'],
  /** Defaults for a new organisation. */
  defaults: { currency: 'SAR', timezone: 'Asia/Riyadh', country: 'SA' }
};

export const isMultiOrg = () => appConfig.organisations === 'multi';
