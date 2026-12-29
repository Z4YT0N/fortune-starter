# Name, brand, languages and modules

`project.json` describes the client. `pnpm kit init` applies it. Everything it does is an edit to files, so read
`git diff` afterwards. You can run it again at any time, for example when the colour changes.

| Key | Meaning |
|---|---|
| `name`, `nameEn` | The system's name in the menu, browser tab and e-mails |
| `slug` | Package name, and the database name that `.env.example` suggests for the server: small letters, digits, hyphens |
| `color` | The client's main colour. The other colours, both themes, e-mails and PDFs follow it |
| `logo` | Path to an `.svg`, `.png` or `.webp`, or `null` for a simple mark in the client's colour. It appears on the menu's colour, so give a version that is readable there |
| `locales` | The first one is the default. With one language the switch disappears |
| `organisations` | `single`: one company, and no screen mentions organisations. `multi`: people belong to several and switch |
| `currency`, `timezone`, `country` | Defaults of a new organisation. The currency of the books cannot change after the first invoice |
| `modules` | Which of the kit's own modules stay. `quotations` and `reports` need `invoicing`; `invoicing` needs `customers` and `catalog`. Modules you add yourself are not listed and never touched |

Printed documents carry the logo and details from the settings page, not from here.

## Fine-tuning the look

- Colours: `src/styles/brand.css` holds two. `theme.css` derives the others; change one there only when the client's
  guidelines ask for it. Green, amber and red mean the same in every project: leave them.
- Font: IBM Plex Sans Arabic, in `public/fonts`, loaded in `src/app/layout.tsx` and `src/core/documents/fonts.ts`. Check
  the licence of a replacement, and that it has all weights in use: 400, 500, 600.
- Sizes and corners: the end of `theme.css`.

## Taking a module out later

```bash
pnpm kit remove quotations
```

It deletes the module's folder, routes, texts and tests, and its line in each registry. It refuses while another module
needs it. Before the first deployment it rebuilds the migrations. After it (when `drizzle/` holds more than the first
three files) it writes a migration that **drops the module's tables**: read it, and back up before you apply it.

Some shared texts, such as the names of permissions, mention modules that are gone. They do no harm.
