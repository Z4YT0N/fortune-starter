# Rules for this codebase

A business system for Saudi companies: Arabic first, permissions checked twice, exact money. `README.md` starts it,
`docs/architecture.md` explains it.

## Before you write code

- A new business area is a module: follow `docs/guides/new-entity.md`. Its code is complete; copy it.
- Look at the module that already does something similar. `customers` for a plain list and form, `invoicing` for priced
  documents, rules in the database, jobs and integrations, `reports` (if the project kept it) for calculations over many
  rows.
- Search `src/components`, `src/lib` and `src/hooks` before you write a helper.

## Rules that must hold

1. **Entry points are wrapped.** Pages: `definePage`. Actions: `defineAction`. Routes: `defineRoute`. The public versions
   need a reason. A test fails otherwise.
2. **Tenant tables have `org_id` and `tenantPolicies()`**, and foreign keys that include `org_id`. Database work runs in
   `withOrg(ctx, (tx) => ...)`. Use `{ system: true }` only for work without a person.
3. **Never build SQL or HTML from text.** Drizzle's `sql` and the `html` template escape values. No `sql.raw`, no
   `dangerouslySetInnerHTML`.
4. **Money is integer minor units** and is calculated by `src/lib/money` only. Never `Number(price) * quantity`.
5. **Issued invoices never change.** Not in code, not in a migration. Corrections are credit notes.
6. **Every change that matters is audited** with `audit()` in the same action.
7. **Texts live in `messages/ar.json` and `en.json`**, never in a component. Arabic is clear Modern Standard Arabic, short,
   and says what happens. No dialect, no exclamation marks.
8. **Directions are logical:** `ms-`, `pe-`, `start-`, `text-start`. Wrap phone numbers, codes and dates in `<Ltr>`, typed
   text in `<Name>`, amounts in `<Money>`. Digits are Western in both languages.
9. **After the first deployment, migrations only go forward:** `pnpm db:generate`, read the SQL, commit it. Never edit an
   applied migration and never run `pnpm db:baseline` again.
10. **No secrets in the repository.** A new variable goes into `src/config/env.ts` and `.env.example`.
11. **A new dependency needs a reason.** pnpm refuses packages younger than seven days and packages with install scripts;
    read such a script before you allow it in `pnpm-workspace.yaml`.

## Done means

`pnpm typecheck && pnpm lint && pnpm format:check && pnpm test` pass, and for a change on a screen also
`pnpm build && pnpm test:e2e`. Look at the screen in Arabic and English, light and dark, on a phone and on a desktop.
Code, commits and documents are in English.

<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

<!-- BEGIN:nextjs-agent-upgrade -->

## Next.js upgrade reminders

Upgrade reminders emitted by this project's installed Next.js CLI during `next dev` or `next build` are part of the `experimental.agentUpgrade` workflow. Follow these reminders' instructions while respecting user instructions declining upgrades.

<!-- END:nextjs-agent-upgrade -->
