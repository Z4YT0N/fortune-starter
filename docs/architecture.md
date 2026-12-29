# Architecture

Read this once before you change the core. For daily work `AGENTS.md` and
[adding an entity](guides/new-entity.md) are enough.

## Where things are

| Folder | Holds |
|---|---|
| `src/app` | Pages and routes. Thin: they check access, load data, and hand it to a component. |
| `src/modules/<name>` | Everything one business area owns: table, rules, queries, actions, screens, texts, demo data, tests. |
| `src/core` | The platform: accounts, organisations, permissions, audit, files, jobs, notifications, settings, documents, integrations. |
| `src/components` | Shared interface parts. `ui/` is shadcn/ui on Base UI, converted to logical directions. |
| `src/lib` | Small pure helpers: money, dates, text, validation, forms. |
| `src/config` | The project's name, languages, brand, and the list of environment variables. |
| `scripts` | Development database, migrations, demo data, `pnpm kit`, release folder. |

A module joins the app through one line in each of `src/modules/index.ts` (menu, permissions),
`server.ts` (lists, documents, jobs, search, overview blocks, settings sections), `schema.ts` (tables) and
`messages.ts` (texts). `core` never imports a particular module.

## A request

1. `proxy.ts` adds security headers. It makes no access decisions.
2. The page, route or action is made with `definePage`, `defineRoute` or `defineAction`. Each resolves the
   context (person, organisation, permissions) from the session and refuses when the permission is missing.
   `tests/unit/entry-points.test.ts` fails when an entry point is not made this way.
3. Database work runs inside `withOrg(ctx, (tx) => ...)`: one transaction that carries the person's identity. A second
   one inside it is an error. An action that waits for another company's server uses `defineLongAction`, which holds no
   transaction open while it waits.
4. Postgres checks again, with row-level security and triggers.

Pages read on the server. List state (search, filters, sorting, page) lives in the address, so a screen can be
bookmarked and exported. The browser fetches only where it must: pickers, search, notifications.

## Isolation

- Two database logins. Migrations use the owner. The app uses a login that owns nothing and cannot bypass
  row-level security; the server refuses to start with any other.
- `withContext` sets `app.user_id` and `app.org_id` for one transaction. Policies call `app.can('invoices.issue')`,
  which reads the active membership and the role from the tables.
- Foreign keys between tenant tables include `org_id`, so a row cannot point into another organisation.
- **The limit of this protection:** the database believes the identity the app gives it. It protects against a
  forgotten `where`, a missing check and a wrong id in the address. It does not protect against somebody who can
  run any SQL as the app, because they could set the identity as well. So never build SQL from text:
  `sql.raw` is allowed in one file, and a test keeps it there.
- Work without a person (jobs, webhooks) uses `{ system: true, orgId }`. It passes the read policies of one
  organisation. Use it only where the caller has been checked in another way.

## Permissions

The code owns the list: each module declares its permissions and what each one requires. Roles belong to an
organisation and are edited in the matrix. The owner role holds everything and cannot be edited, and the last
active owner cannot be removed. Nobody can grant a permission they lack or touch a role above their own. There are
no exceptions per person: make another role.

## Money

- Amounts are integers in minor units (halalas). Quantities and unit prices are exact decimals. No floating point.
- `calculateDocument()` in `src/lib/money` is the only calculation. The editor, saving, conversion and printing use it.
- Rounding is half away from zero, at these points only:
  1. line = round(quantity × price) − round(that × line discount %)
  2. the discount on the document is divided over the VAT groups by largest remainder, so the parts add up
  3. VAT = round(taxable amount × rate), once for each VAT group, as EN 16931 and ZATCA ask
- **The credit note that closes an invoice takes what is left**, it is not calculated: several notes that are each
  rounded correctly can miss the invoice by a halala. `src/modules/invoicing/credit.ts` and `app.closes_invoice` in the
  database hold the same rule.
- In the currency of the books, the amount before VAT is converted once and shared over the VAT groups by largest
  remainder; VAT is converted for each group.
- When an invoice is issued, a trigger adds everything up again and refuses figures that do not agree.
- Prices are entered without VAT. Prices that include VAT are not supported.

## Invoices

- A draft has no number and can change. Issuing takes the number, the time and the QR code, and freezes the row,
  its lines and its VAT. Triggers refuse every later change, also from the database owner.
- Numbers come from one counter row per kind. The row stays locked until the transaction ends: no duplicates, and a
  failure gives the number back, so there are no gaps. Counters never go back. The year in a number is decoration.
- `issue_seq` counts all tax documents of an organisation together. Nothing uses it yet; phase two of ZATCA needs it.
- The seller, the customer and the bank account are copied onto the invoice when it is issued, so an old invoice always
  prints as it was sent. The person issues the version they looked at; a draft that changed meanwhile is refused.
- Corrections are credit notes. They use the VAT rate of their invoice and cannot exceed it in total.
- Payments are added or voided, never edited. What is paid and what is due is always calculated, in the view
  `invoice_balances`.

## Background work

`enqueue(tx, job, payload)` adds a job in the same transaction as the change it belongs to. Workers take jobs with
`for update skip locked`, so any number of servers can run. A failed job is tried again with growing pauses and ends
as `dead`; the jobs screen shows it with a retry button. A job can run twice, so make it safe to repeat. E-mails with
sign-in links do not go through jobs: administrators can read the table.

## Documents

One HTML template per document serves the preview, printing and the PDF. The PDF is made by Chromium with scripts and
network switched off. The `html` template escapes every value.

## Decisions

- [0001: the base](decisions/0001-base.md)
- [0002: what we built instead of adopting](decisions/0002-own-parts.md)
