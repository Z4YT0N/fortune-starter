import type { Metadata, Viewport } from 'next';
import { NextIntlClientProvider } from 'next-intl';
import { getLocale } from 'next-intl/server';
import localFont from 'next/font/local';
import { headers } from 'next/headers';
import type { ReactNode } from 'react';
import { Providers } from '@/components/providers';
import { appConfig } from '@/config/app';
import { brand } from '@/config/brand';
import { directionOf } from '@/i18n/locale';
import '@/styles/globals.css';

// IBM Plex Sans Arabic (SIL Open Font License), served from here. The Latin half comes first so that
// digits and Latin words use it; it must not bring a fallback font, or Arabic would be drawn with that.
const latin = localFont({
  variable: '--font-latin',
  display: 'swap',
  adjustFontFallback: false,
  src: [
    { path: '../../public/fonts/plex-latin-400.woff2', weight: '400' },
    { path: '../../public/fonts/plex-latin-500.woff2', weight: '500' },
    { path: '../../public/fonts/plex-latin-600.woff2', weight: '600' }
  ]
});
const arabic = localFont({
  variable: '--font-arabic',
  display: 'swap',
  adjustFontFallback: false,
  src: [
    { path: '../../public/fonts/plex-arabic-400.woff2', weight: '400' },
    { path: '../../public/fonts/plex-arabic-500.woff2', weight: '500' },
    { path: '../../public/fonts/plex-arabic-600.woff2', weight: '600' }
  ]
});

export async function generateMetadata(): Promise<Metadata> {
  const name = (await getLocale()) === 'ar' ? appConfig.name : appConfig.nameEn;
  return { title: { default: name, template: `%s | ${name}` }, icons: { icon: brand.mark }, robots: { index: false } };
}
export const viewport: Viewport = { themeColor: brand.color, width: 'device-width', initialScale: 1 };

export default async function RootLayout({ children }: { children: ReactNode }) {
  const locale = await getLocale();
  const nonce = (await headers()).get('x-nonce') ?? undefined;
  return (
    <html lang={locale} dir={directionOf(locale)} className={`${latin.variable} ${arabic.variable}`} suppressHydrationWarning>
      <body>
        <NextIntlClientProvider>
          <Providers dir={directionOf(locale)} nonce={nonce}>
            {children}
          </Providers>
        </NextIntlClientProvider>
      </body>
    </html>
  );
}
