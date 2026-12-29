# Integrations

Each one is a small interface in `src/core/integrations/<name>/index.ts` with a local version that needs no account.
Choose the real one in the environment (`.env.example` explains each value). Production refuses the local e-mail and
payment versions unless `ALLOW_LOCAL_DRIVERS=true`.

| | Local version | Real version | State of the real one |
|---|---|---|---|
| E-mail | Files in `.data/outbox`, shown at `/dev/outbox` | SMTP (`EMAIL_DRIVER=smtp`) | Standard library, not tried with a live account |
| WhatsApp | The same folder | Meta Cloud API (`WHATSAPP_DRIVER=meta`) | Written from Meta's documentation, not tried live |
| Payment | A pretend page at `/dev/pay` | Moyasar (`PAYMENTS_DRIVER=moyasar`) | Tested against a stand-in server, not tried live |
| Files | `STORAGE_DIR` on the disk | S3, R2, MinIO, Supabase Storage (`STORAGE_DRIVER=s3`) | Signed requests, not tried live |

**Try each real one with the client's own test account before you go live.**

## WhatsApp

Meta allows a business to start a conversation only with an approved template. Create these three in the languages of
the project, each with four body variables: customer, document number, amount, link.

| Template | Sent |
|---|---|
| `invoice_issued` | when somebody sends an invoice |
| `invoice_overdue` | as a reminder, if reminders are switched on |
| `invoice_credit_note` | when somebody sends a credit note |

## Online payment

The invoice menu makes a payment link for the amount due. When the gateway calls
`/api/webhooks/payments/<organisation>/<link>`, the app ignores what the call says and asks the gateway with its own
key. A forged call therefore changes nothing. When the amount due changes, a job closes the pages that ask for the old
amount. If money arrives that does not fit the invoice, the people who record payments get a notification, and the
invoice shows it until somebody marks it as handled.

There is one gateway account for the whole installation. With `organisations: "multi"` every company's customers would pay
into it, so give each company its own key first.

## Files

Files are private. `/api/files/<id>` checks the permission of the record they belong to. With S3 the browser uploads
straight to the bucket with a signed address: allow `PUT` from the app's address in the bucket's CORS rules.

## Another provider

Write one file that implements the interface, add it to the list in that folder's `index.ts`, and add its variables to
`src/config/env.ts` and `.env.example`. Nothing else changes.
