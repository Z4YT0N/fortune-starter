# 0002: What we built instead of adopting

Date: 2026-12-29. Status: accepted.

**Organisations and roles are ours, not Better Auth's plugin.** The plugin keeps memberships and roles behind its own
interface. Row-level security needs them as ordinary tables that a policy can read, with rules the database enforces:
the last owner, no granting above yourself. Better Auth keeps what it is good at: passwords, sessions, two-factor.

**The job queue is one table, not pg-boss or a queue service.** A job must be saved in the same transaction as the
invoice it sends. One table does that, runs on a VPS and on Vercel with the same code, and is about 130 lines to read.
Move to a queue service when a client has thousands of jobs a minute.

**Row-level security next to checks in the code.** The checks in the code give good messages. The rules in the database
hold when somebody forgets a check. The price is that every query runs in a transaction and that new tables need
policies; `tenantPolicies()` writes them.

**PDF through Chromium.** It is the only free route that shapes Arabic correctly and uses the same HTML and CSS as the
screen. It needs about 300 MB of memory while it prints.

**Our own data table.** The base's table held its state in the browser. Lists here are sorted, filtered and paged by the
database, and their state is the address. One component of 200 lines replaced a library and its adapters.

**Left out on purpose**

| Not included | Why |
|---|---|
| ZATCA phase two | A project of its own: see [the ZATCA guide](../guides/zatca.md) |
| Debit notes | Rare. Issue another invoice for the difference |
| Prices including VAT | A second way to calculate everything. Add it for the client who needs it |
| Exceptions per person | Nobody can say afterwards why somebody could do something. Roles stay readable |
| Several branches with their own numbering | One sequence per organisation. In multi-organisation mode a branch can be an organisation |
| Subscription billing, page builder, mobile app, plugins | Out of scope for a client system |
| A separate worker process | The web server runs jobs. Split it when jobs slow the screens down |
