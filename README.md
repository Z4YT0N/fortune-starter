# Fortune Starter

[![CI](https://github.com/Z4YT0N/fortune-starter/actions/workflows/ci.yml/badge.svg)](https://github.com/Z4YT0N/fortune-starter/actions/workflows/ci.yml)

A free starter kit for business systems in Saudi Arabia, Arabic first. It gives you what every such system needs on the
first day, working and tested, so you can begin with what is particular to your client.

![The overview in Arabic, with money owed by customers and sales by month](docs/images/overview.png)

- **Accounts:** invitations, password reset, two-factor sign-in, session list
- **Permissions:** roles in an editable matrix, checked in the server and again in the database
- **Business:** customers, products, quotations, invoices, part payments, credit notes, reports
- **Saudi invoices:** Arabic and bilingual PDF, exact VAT, numbers without gaps, QR code of ZATCA phase one
- **Interface:** Arabic from right to left and English, light and dark, phone and desktop
- **Also there:** search, notifications, files with access control, activity log, background jobs, Excel export
- **Yours to change:** one command sets the name, colour, logo, languages and modules

Next.js 16, React 19, TypeScript, Tailwind 4, Postgres with Drizzle, Better Auth.

![An issued invoice with its payments](docs/images/invoice.png)

## Know this first

- **ZATCA phase two is not included.** Many companies must use it already:
  [what that means and what is missing](docs/guides/zatca.md). This is not tax advice.
- E-mail, WhatsApp, online payment and S3 storage were written from the providers' documentation and have not been tried
  with live accounts. [Try them with test accounts first](docs/guides/integrations.md).
- CI deploys the Docker image, backs it up, restores it and goes back from a broken version on every push. No live server
  runs it yet, and the Vercel guide has not been tried.

## Run it

You need **Node 24** or newer, **git**, and Chrome, Edge or Chromium for PDF files. No Docker and no database: the
project brings its own Postgres for development. On Windows keep the folder's path short, such as `C:\work\my-client`.

```bash
git clone https://github.com/Z4YT0N/fortune-starter && cd fortune-starter
corepack enable          # makes pnpm available; on Windows in a terminal opened as administrator
pnpm install
pnpm dev
```

`pnpm dev` writes `.env`, starts Postgres and serves <http://localhost:3000>. Leave it running. In a second terminal:

```bash
pnpm db:seed
```

That creates a fictional company with a year of invoices, and prints the accounts with their password. Sign in as
`owner@ofoq.example`. E-mails and WhatsApp messages are not sent; read them at <http://localhost:3000/dev/outbox>.

To start again from nothing, stop `pnpm dev` and delete the folder `.data`. It holds the database, uploaded files and
messages.

## Start a client's project

1. Copy the code without its history:

   ```bash
   git clone --depth 1 https://github.com/Z4YT0N/fortune-starter my-client
   cd my-client
   rm -rf .git && git init
   git add -A && git commit -m "Start from fortune-starter"
   pnpm install
   ```

   In PowerShell the third line is `Remove-Item -Recurse -Force .git; git init`.

2. Describe the client in `project.json`: name, colour, logo, languages, modules to keep.
   [Every key is explained here](docs/guides/new-project.md).

3. Apply it. `git diff` shows what changed; then look at the result:

   ```bash
   pnpm kit init
   pnpm dev
   ```

4. With `pnpm dev` running, create the client's company and its first account in a second terminal. It asks for a name,
   an e-mail address, the company's name and a password of 10 characters or more. For demo data use `pnpm db:seed`
   instead:

   ```bash
   pnpm create-admin
   ```

5. Commit. Then build the first feature of the client: [add an entity, from table to screen](docs/guides/new-entity.md).

Fill in the company's details under Settings before you issue the first invoice.

## Commands

| | |
|---|---|
| `pnpm dev` | Database, migrations and the app. For another port, change it in `APP_URL` in `.env` |
| `pnpm db:generate --name <what>` | Makes a migration from a change in a `schema.ts` |
| `pnpm test` | Unit and database tests. Starts its own Postgres |
| `pnpm build && pnpm test:e2e` | The production build, tested in a real browser |
| `pnpm typecheck`, `pnpm lint`, `pnpm format` | |
| `pnpm kit remove <module>` | Takes a module out |
| `pnpm check:guide` | Proves that the entity guide still works |

## Guides

- [Name, brand, languages and modules](docs/guides/new-project.md)
- [Add an entity, from table to screen](docs/guides/new-entity.md)
- [Architecture](docs/architecture.md): how requests, isolation, money and invoices work
- [Saudi e-invoicing](docs/guides/zatca.md): what is included, and that **phase two is not**
- [E-mail, WhatsApp, payment, files](docs/guides/integrations.md)
- [Deploy to a server](docs/guides/deploy-vps.md), [deploy to Vercel](docs/guides/deploy-vercel.md),
  [backup and restore](docs/guides/backup-restore.md)
- Decisions: [the base](docs/decisions/0001-base.md), [what we built ourselves and what we left out](docs/decisions/0002-own-parts.md)

`AGENTS.md` holds the rules for people and coding agents who change the code.

## Contributing

Issues and pull requests are welcome, in English or Arabic. Read `AGENTS.md` first; its last list says when a change is
done. Report vulnerabilities [privately](SECURITY.md).

## Licence

[MIT](LICENSE). Use it for your own systems and for your clients, also commercially. Keep `LICENSE` and the folder
`licenses/` in your copy: the kit contains parts of
[next-shadcn-dashboard-starter](https://github.com/Kiranism/next-shadcn-dashboard-starter) (MIT) and the typeface IBM Plex
Sans Arabic (SIL Open Font License).
