# Saudi e-invoicing (ZATCA)

This is a developer's summary, not tax advice. Checked on 29 December 2026 against ZATCA's *Security Features
Implementation Standards* v1.2, the *XML Implementation Standard* and the published wave announcements. Check
[zatca.gov.sa](https://zatca.gov.sa) again before a client goes live.

## Phase one is included

- Issued invoices and credit notes with a gap-free number, issue time, seller, buyer, VAT per rate and Arabic text.
- Tax invoices for businesses, simplified invoices for individuals.
- The QR code with tags 1 to 5: seller name, VAT number, time in UTC, total, VAT. It is tested against ZATCA's own
  examples in `tests/unit/zatca-qr.test.ts`.
- What the rules forbid is impossible: changing or deleting an issued invoice, resetting a counter, editing the log,
  using the system without signing in, default passwords.
- Before issuing, the app checks that the seller's and buyer's details are complete and names what is missing.

Two points the specification leaves open, and what the kit does: for an invoice in another currency the QR shows the
invoice currency and the printed invoice also shows VAT in SAR; the VAT-free categories need a reason code, which the
settings page asks for.

## Phase two is NOT included

A company in a phase-two wave cannot use the kit's invoicing as it is. Since 30 June 2026 this covers every business
above SAR 375,000 in annual revenue subject to VAT, and from 1 February 2027 above SAR 187,500. **Ask every client for
their wave before you promise invoicing.**

What it takes:

1. UBL 2.1 XML for each document, and PDF/A-3 with the XML inside for sending.
2. Registering each unit with ZATCA (Fatoora portal), certificates, and storing the private key safely.
3. A hash of every document that includes the hash of the one before it.
4. A cryptographic stamp and QR tags 6 to 9.
5. Clearance of tax invoices before the customer receives them, and reporting of simplified ones within 24 hours, with
   retries and a screen for rejected documents.

A certified provider with an API is usually cheaper than building this.

The place for it is `src/modules/invoicing/einvoicing.ts`: `afterIssue` runs inside the transaction that issues a
document. Enqueue a job there. `issue_seq`, the document's UUID and the frozen row are ready for it.

## Dates worth telling the client

- A credit note is due within 15 days after the month in which the return or change happened.
- Simplified invoices to a business are allowed only below SAR 1,000.
