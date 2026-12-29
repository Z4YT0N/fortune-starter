# Deploy to Vercel

> Not tried yet: this guide follows the documentation. The VPS route is the one the kit is built around. Take this one
> when the client already works with Vercel.

What is different there: no disk, no process that stays alive, no Chromium.

1. **Database.** Any Postgres 15 or newer, for example from the Vercel Marketplace. The extension `pg_trgm` must be
   available. For `DATABASE_URL` use the pooled address in *transaction* mode, and
   `DATABASE_POOL_MAX=3`.
2. **Migrations** run from your machine or from CI, never from the Vercel build:
   `DATABASE_MIGRATION_URL=... DATABASE_URL=... pnpm db:migrate`, then `pnpm create-admin`. Do not add
   `DATABASE_MIGRATION_URL` to Vercel: the app refuses to start with it.
3. **Files:** `STORAGE_DRIVER=s3` with a private bucket. The disk disappears after each request.
4. **Jobs:** `JOBS=cron` and a long random `CRON_SECRET`. Something has to call the route every minute. On the Pro plan
   add `vercel.json`; Vercel sends the secret by itself:

   ```json
   { "crons": [{ "path": "/api/cron/jobs", "schedule": "* * * * *" }] }
   ```

   The Hobby plan runs crons once a day, which is too rare for e-mails. Use an external cron service with the header
   `Authorization: Bearer <CRON_SECRET>`.
5. **Visitor address:** `CLIENT_IP_HEADER=x-vercel-forwarded-for`.
6. **PDF.** The preview, printing and the QR code work without Chromium. For PDF files, change `launch()` in
   `src/core/documents/pdf.ts` to use the package `@sparticuz/chromium`, in the version that matches `puppeteer-core`.
   Until then the PDF button and invoices by e-mail fail; the jobs screen shows it.
