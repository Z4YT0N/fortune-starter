import type { NextConfig } from 'next';
import createNextIntlPlugin from 'next-intl/plugin';

const config: NextConfig = {
  // A self-contained server for the VPS image. Vercel ignores it.
  output: process.env.VERCEL ? undefined : 'standalone',
  poweredByHeader: false,
  // Its badge covers buttons on a phone. Errors still open their own window.
  devIndicators: false,
  // Read at run time by the PDF renderer and by migrations.
  outputFileTracingIncludes: { '/api/documents/**': ['./public/fonts/*'], '/api/cron/jobs': ['./public/fonts/*'] },
  outputFileTracingExcludes: { '*': ['./.data/**', './docs/**', './tests/**'] },
  serverExternalPackages: ['pg', 'pino', 'puppeteer-core', 'nodemailer']
};

export default createNextIntlPlugin('./src/i18n/request.ts')(config);
