# Build plan

Status: working document. It becomes `docs/architecture.md` when the kit is finished.

## Goal

A FortuneCode developer (or coding agent) copies this repository in the morning and is building the
client's own features by the end of the day. Every choice below is judged by: easy to understand,
rename, extend and remove.

## Base

`Kiranism/next-shadcn-dashboard-starter` (MIT) for the application shell, UI components, data table and
form fields. Clerk, Sentry and every demo feature are removed. Identity comes from Better Auth (MIT).
Comparison and reasons: `docs/decisions/0001-base.md`.

## Stack

Next.js 16 App Router, React 19, TypeScript 7, Tailwind 4, shadcn/ui on Base UI, next-intl, Better
Auth, Drizzle, Postgres 15+, Zod 4, TanStack Table/Form, TanStack Query only where the browser fetches
(pickers, search, notifications), pnpm. No Zustand: nothing needs it.

## Architecture

- `src/app`: thin route files. `src/modules/<name>`: everything a business module owns (manifest,
  schema, queries, actions, components, messages, tests). `src/core`: accounts, organisations,
  permissions, audit, files, jobs, notifications, settings. `src/lib`: pure helpers (money, dates, text).
- Reads: Server Components call query functions. List state lives in the URL.
- Writes: Server Actions built with `defineAction({ permission, input }, handler)`. Route handlers are
  built with `defineRoute`. A test fails the build when an exported action or route is not wrapped.
- One request context: `{ user, org, member, permissions, locale, timezone }`, resolved on the server
  once per request. Unknown never means allowed.
- Module registry: each module's manifest contributes navigation, permissions, search, overview widgets
  and jobs, and declares which modules it requires. `pnpm kit remove <module>` deletes the folder, its
  routes and its registry line, then a generated migration drops its tables.

## Data access and isolation

- Two Postgres roles. Migrations run as the owner. The app and the worker run as `app_user`: not the
  owner, no BYPASSRLS. The app refuses to start when connected as a role that can bypass RLS.
- Every tenant table has `org_id`, and composite foreign keys `(org_id, parent_id)` so a row can never
  point into another organisation.
- `withContext(ctx, tx => ...)` opens a transaction and sets `app.user_id` and `app.org_id` locally.
- RLS policies on every tenant table check the organisation and `app.can('invoices.issue')`, a stable
  SECURITY DEFINER function that reads active membership and the role's permissions from the database.
  The server checks the same permission first, to give a proper error.
- Single-company mode is the default: one organisation exists and no screen mentions it. Multi mode adds
  a switcher and a create screen.

## Permission model

- The code owns the catalogue (`invoices.read`, `invoices.write`, `invoices.issue`, ...). Each permission
  declares what it requires. Roles belong to an organisation and are edited in a matrix. The owner role
  is locked with every permission; the last active owner cannot be removed, disabled or demoted.
- Nobody can grant a permission they do not hold.
- No per-person overrides: roles only.

## Money and documents

- Amounts are integer minor units (`bigint`), quantities and unit prices are exact decimals. All maths is
  BigInt, half-up. Line net is rounded after quantity x price less discount. Document discount is
  allocated over VAT groups by largest remainder. VAT is rounded once per VAT group (EN 16931 / ZATCA).
- One pure function `calculateDocument()` serves preview, save, conversion and print.
- `invoices` holds invoices and credit notes. A draft is editable and has no number. Issuing, in one
  transaction: lock the row, recalculate, take the next number from a counter row
  (`INSERT ... ON CONFLICT DO UPDATE ... RETURNING`), freeze seller, buyer, lines, totals, timestamp and
  QR, write audit, enqueue follow-up jobs. A rollback returns the number, so there are no gaps.
- Database triggers block update and delete of issued documents, their lines and taxes, of payments
  (void only, once) and of the audit log.
- Payments are partial or full, checked against the balance while the invoice row is locked. Payment
  status is derived from paid and credited totals.
- Credit notes reference the original and a reason, and cannot exceed what is left to credit.
- ZATCA phase one QR (tags 1-5) with ZATCA's published test vectors. Phase two is not included: a single
  `EInvoicing` interface is called after issue.

## Documents (PDF)

One HTML renderer per document, used for screen, paper and PDF. PDF is headless Chromium through
puppeteer-core with fonts embedded and network blocked. Language is Arabic or bilingual; ZATCA requires
Arabic on tax invoices.

## Integrations and jobs

- `EmailSender`, `WhatsAppSender`, `PaymentGateway`, `FileStorage`: one small interface each, a local
  implementation that needs no account, and one real adapter (SMTP, Meta Cloud API, Moyasar,
  S3-compatible).
- `jobs` table with `FOR UPDATE SKIP LOCKED`, exponential retry, idempotency key and a run log. Jobs are
  enqueued in the same transaction as the business change. On a VPS a worker process runs them; on Vercel
  a cron route does. Own table rather than pg-boss: one migration system, one mental model, same code on
  both hosts.

## Local database

`pnpm dev` starts a real Postgres 18 from the `embedded-postgres` package when no `DATABASE_URL` server is
reachable. Real Postgres, not PGlite, because RLS roles and concurrent numbering must be tested for real.

## Testing

Vitest: unit (money, QR, dates, text), integration against real Postgres (denials, isolation, numbering
under concurrency, payment states, invitations). Browser journeys use puppeteer-core, already needed
for PDF, so no second browser tool.

## Slices, in order

1. Base stripped, tokens, fonts, RTL, i18n, local database, CI skeleton.
2. Accounts: sign-in, reset, verification, two-factor, sessions, rate limits.
3. Organisations, roles, matrix, RLS, invitations, audit.
4. Shell, design direction on three real screens, data table, forms.
5. Customers and products.
6. Money engine, invoices, numbering, credit notes, payments, PDF, QR.
7. Quotations and conversion. Reports. Overview. Search. Notifications.
8. Files, integrations, jobs, settings.
9. Operations: seed, health, logs, backup, Docker, Vercel, CI.
10. Reuse: init command, module removal, new-entity guide, docs.
11. Security review, browser checks, dry run from the README.
