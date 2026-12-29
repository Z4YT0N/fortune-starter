/**
 * Project configuration. `pnpm kit init` writes this file; edit it by hand afterwards.
 * Nothing secret goes here: secrets are environment variables (see `src/config/env.ts`).
 */
export const appConfig = {
  name: 'منصة الأعمال',
  nameEn: 'Business Platform',
  /**
   * `single`: one company uses the system and no screen mentions organisations.
   * `multi`: people can belong to several organisations and switch between them.
   */
  organisations: 'single' as 'single' | 'multi',
  /** The first language is the default. Remove one to hide the language switch. */
  locales: ['ar', 'en'] as const,
  /** Defaults for a new organisation. */
  defaults: { currency: 'SAR', timezone: 'Asia/Riyadh', country: 'SA' }
};

export type Locale = (typeof appConfig.locales)[number];
export const isMultiOrg = () => appConfig.organisations === 'multi';
