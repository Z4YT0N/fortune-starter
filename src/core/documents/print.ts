import 'server-only';
import { toString as qrSvg } from 'qrcode';
import { brand } from '@/config/brand';
import { formatDay } from '@/lib/dates';
import { html, raw, type Html } from '@/lib/html';
import { amountInWords, currencyLabel, formatAmount, formatPrice, formatQuantity, trimDecimal } from '@/lib/money';
import { isolateNumbers } from '@/lib/text';
import type { BankDetails, Party } from './columns';
import { documentFonts } from './fonts';
import type { DocumentSettings } from './settings';

/** Arabic text with its translation. The translation is printed only on bilingual documents. */
export type Label = [ar: string, en: string];

export type PrintLine = {
  name: string;
  nameEn: string | null;
  description: string | null;
  quantity: string;
  unit: string;
  unitPrice: string;
  discountPercent: string;
  net: number;
  taxRate: string;
  taxAmount: number;
};

export type PrintDocument = {
  /** Frozen on an issued document. Without it, today's settings are printed. */
  bank?: BankDetails | null;
  title: Label;
  number: string | null;
  /** Printed across the page of something that is not final. */
  watermark?: Label;
  facts: { label: Label; value: string; ltr?: boolean }[];
  seller: Party;
  buyer: Party;
  buyerLabel: Label;
  lines: PrintLine[];
  currency: string;
  subtotal: number;
  discountTotal: number;
  taxableTotal: number;
  taxes: { category: string; rate: string; reason: string | null; taxable: number; tax: number }[];
  taxTotal: number;
  total: number;
  /** VAT in the books' currency, for documents in another one. */
  taxInBase?: { amount: number; currency: string };
  paid?: { amount: number; balance: number };
  qr: string | null;
  notes: string | null;
  terms: string | null;
  /** Lines for signatures at the foot. */
  signatures?: Label[];
  logo: string | null;
};

const L = {
  vat: ['الرقم الضريبي', 'VAT No.'],
  cr: ['السجل التجاري', 'CR No.'],
  id: ['رقم الهوية', 'ID No.'],
  seller: ['البائع', 'Seller'],
  item: ['البيان', 'Description'],
  quantity: ['الكمية', 'Qty'],
  price: ['سعر الوحدة', 'Unit price'],
  discount: ['الخصم', 'Discount'],
  net: ['الصافي', 'Net'],
  tax: ['الضريبة', 'VAT'],
  gross: ['شامل الضريبة', 'Incl. VAT'],
  subtotal: ['المجموع', 'Subtotal'],
  taxable: ['الإجمالي الخاضع للضريبة', 'Taxable amount'],
  taxableNone: ['غير خاضع للضريبة', 'Not subject to VAT'],
  total: ['الإجمالي', 'Total'],
  paid: ['المدفوع', 'Paid'],
  balance: ['المتبقي', 'Balance due'],
  notes: ['ملاحظات', 'Notes'],
  terms: ['الشروط والأحكام', 'Terms and conditions'],
  bank: ['الحساب البنكي', 'Bank account'],
  iban: ['الآيبان', 'IBAN'],
  phone: ['هاتف', 'Tel']
} satisfies Record<string, Label>;

/**
 * On a screen narrower than the paper the page shrinks until it fits. In steps of 20 pixels, because the page has no
 * scripts. Printing and PDF files are not affected.
 */
const FIT = Array.from({ length: 27 }, (_, step) => 820 - step * 20)
  .map((width) => `@media screen and (max-width:${width}px){body{zoom:${((width - 20) / 794).toFixed(3)};margin:0 auto;box-shadow:none}}`)
  .join('\n');

export const DOCUMENT_CSS = `
@page{size:A4;margin:12mm 12mm 16mm;@bottom-center{content:counter(page) " / " counter(pages);font:9px 'Doc Latin',sans-serif;color:#777}}
*{box-sizing:border-box;margin:0;padding:0}
html{-webkit-print-color-adjust:exact;print-color-adjust:exact}
body{font:400 11.5px/1.65 'Doc Latin','Doc Arabic',Tahoma,sans-serif;color:#1b1f20;background:#fff;font-variant-numeric:tabular-nums}
b,th,h1,h2{font-weight:600}
bdi{unicode-bidi:isolate}
.en{display:block;text-align:-webkit-match-parent;text-align:match-parent;font-size:.8em;line-height:1.4;color:#6a7072;font-weight:400}
.head{display:flex;justify-content:space-between;align-items:flex-start;gap:10mm;padding-bottom:5mm;border-bottom:2.5px solid var(--brand)}
.head img{max-height:18mm;max-width:48mm;display:block}
.company{display:flex;gap:4mm;align-items:center}
.company h2{font-size:15px;line-height:1.5}
.muted{color:#565c5e}
.title{text-align:end}
.title h1{font-size:20px;line-height:1.4;color:var(--brand)}
.title .number{font-size:14px;font-weight:600}
.meta{display:grid;grid-template-columns:1fr 1fr;gap:4mm 10mm;padding:5mm 0}
.meta h2{font-size:11px;color:#565c5e;margin-bottom:1mm}
.party .name{font-size:13px;font-weight:600}
.facts{display:grid;grid-template-columns:auto 1fr;gap:.6mm 5mm;align-content:start}
.facts dt{color:#565c5e}
.facts dd{font-weight:600}
table{width:100%;border-collapse:collapse}
thead{display:table-header-group}
th{background:color-mix(in srgb,var(--brand) 9%,#fff);text-align:start;padding:2mm 2.2mm;font-size:10.5px;line-height:1.4;vertical-align:bottom}
td{padding:2mm 2.2mm;border-bottom:1px solid #e3e6e6;vertical-align:top}
tr{break-inside:avoid}
.n{text-align:right;white-space:nowrap}
.desc{color:#565c5e;font-size:10.5px;white-space:pre-line}
.foot{display:flex;justify-content:space-between;gap:10mm;margin-top:4mm;break-inside:avoid}
.foot .side{flex:1;min-width:0}
.qr{width:33mm;height:33mm}
.qr svg{width:100%;height:100%;display:block}
.totals{width:78mm;align-self:flex-start}
.totals td{padding:1.4mm 2.2mm;border:0}
.totals .sum td{border-top:1.5px solid #1b1f20;font-size:14px;font-weight:600;padding-top:2mm}
.words{margin-top:3mm;font-weight:600}
.block{margin-top:4.5mm;break-inside:avoid}
.block h2{font-size:11px;color:#565c5e}
.block p{white-space:pre-line}
.signs{display:flex;gap:12mm;margin-top:14mm;break-inside:avoid}
.signs div{flex:1;border-top:1px solid #8b9294;padding-top:1.5mm;color:#565c5e}
.footer{margin-top:6mm;padding-top:2.5mm;border-top:1px solid #e3e6e6;color:#565c5e;font-size:10px;text-align:center;white-space:pre-line}
.mark{position:fixed;inset:0;display:grid;place-items:center;font-size:92px;font-weight:600;color:#000;opacity:.055;transform:rotate(-24deg);pointer-events:none}
@media screen{html{background:#e9ebeb}body{width:210mm;min-height:297mm;margin:6mm auto;padding:12mm;box-shadow:0 1px 6px rgb(0 0 0/.18)}}
${FIT}
`;

/**
 * The one renderer for every document: what the preview shows, what the printer prints and what the PDF
 * contains. Everything comes from the frozen document, so a reprint is always the same.
 */
export async function renderDocument(doc: PrintDocument, settings: DocumentSettings, options: { inlineFonts: boolean }): Promise<string> {
  const both = settings.language === 'bilingual';
  const bank = doc.bank ?? settings;
  const label = ([ar, en]: Label) => (both ? html`${ar}<span class="en" dir="ltr">${en}</span>` : html`${ar}`);
  const line = ([ar, en]: Label) => (both ? html`${ar} <span class="muted" dir="ltr">${en}</span>` : html`${ar}`);
  const ltr = (value: string) => html`<bdi dir="ltr">${value}</bdi>`;
  const money = (amount: number, currency = doc.currency) => ltr(formatAmount(amount, currency));
  const unit = html` <span class="muted">${currencyLabel(doc.currency, 'ar')}</span>`;

  const address = (party: Party) =>
    [[party.buildingNo, party.street].filter(Boolean).join(' '), party.district, [party.city, party.postalCode].filter(Boolean).join(' ')]
      .filter(Boolean)
      .join('، ');
  const identity = (party: Party) => [
    party.vatNumber && html`<div>${line(L.vat)}: ${ltr(party.vatNumber)}</div>`,
    party.idNumber && html`<div>${line(party.idScheme === 'CRN' || party.idScheme === '700' ? L.cr : L.id)}: ${ltr(party.idNumber)}</div>`
  ];
  const party = (who: Party, heading: Label): Html =>
    html`<div class="party">
      <h2>${line(heading)}</h2>
      <div class="name"><bdi>${who.name}</bdi></div>
      ${both && who.nameEn ? html`<div dir="ltr" style="text-align:end">${who.nameEn}</div>` : ''}
      <div>${address(who)}</div>
      ${identity(who)} ${who.phone ? html`<div>${line(L.phone)}: ${ltr(who.phone)}</div>` : ''}
    </div>`;

  const discounted = doc.lines.some((item) => Number(item.discountPercent) > 0);
  const block = (heading: Label, text: string | null) =>
    text
      ? html`<div class="block">
          <h2>${line(heading)}</h2>
          <p><bdi>${text}</bdi></p>
        </div>`
      : '';
  const row = (name: Label, value: Html, className = '') =>
    html`<tr class="${className}">
      <td>${line(name)}</td>
      <td class="n">${value}</td>
    </tr>`;
  const taxName = (tax: PrintDocument['taxes'][number]): Label => [`ضريبة القيمة المضافة (${trimDecimal(tax.rate)}%)`, `VAT (${trimDecimal(tax.rate)}%)`];
  const words = amountInWords(doc.total, doc.currency, 'ar');

  const page = html`<!doctype html>
    <html lang="ar" dir="rtl" style="--brand:${brand.color}">
      <head>
        <meta charset="utf-8" />
        <meta name="viewport" content="width=device-width,initial-scale=1" />
        <title>${doc.title[0]} ${doc.number ?? ''}</title>
        <style>
          ${raw(await documentFonts(options.inlineFonts))}${raw(DOCUMENT_CSS)}
        </style>
      </head>
      <body>
        ${doc.watermark ? html`<div class="mark" aria-hidden="true">${doc.watermark[0]}</div>` : ''}
        <header class="head">
          <div class="company">
            ${doc.logo ? html`<img src="${doc.logo}" alt="" />` : ''}
            <div>
              <h2><bdi>${doc.seller.name}</bdi></h2>
              ${both && doc.seller.nameEn ? html`<div dir="ltr" style="text-align:end">${doc.seller.nameEn}</div>` : ''}
              <div class="muted">${address(doc.seller)}</div>
              <div class="muted">${identity(doc.seller)}${doc.seller.phone ? html`${line(L.phone)}: ${ltr(doc.seller.phone)}` : ''}</div>
            </div>
          </div>
          <div class="title">
            <h1>${doc.title[0]}</h1>
            ${both ? html`<div dir="ltr" class="muted">${doc.title[1]}</div>` : ''} ${doc.number ? html`<div class="number">${ltr(doc.number)}</div>` : ''}
          </div>
        </header>
        <section class="meta">
          ${party(doc.buyer, doc.buyerLabel)}
          <dl class="facts">
            ${doc.facts.map(
              (fact) =>
                html`<dt>${line(fact.label)}</dt>
                  <dd>${fact.ltr ? ltr(fact.value) : html`<bdi>${fact.value}</bdi>`}</dd>`
            )}
          </dl>
        </section>
        <table>
          <thead>
            <tr>
              <th style="width:7mm">#</th>
              <th>${label(L.item)}</th>
              <th class="n">${label(L.quantity)}</th>
              <th class="n">${label(L.price)}</th>
              ${discounted ? html`<th class="n">${label(L.discount)}</th>` : ''}
              <th class="n">${label(L.net)}</th>
              <th class="n">${label(L.tax)}</th>
              <th class="n">${label(L.gross)}</th>
            </tr>
          </thead>
          <tbody>
            ${doc.lines.map(
              (item, index) =>
                html`<tr>
                  <td class="muted">${index + 1}</td>
                  <td>
                    <bdi>${isolateNumbers(item.name)}</bdi
                    >${both && item.nameEn ? html`<span class="en" dir="ltr">${item.nameEn}</span>` : ''}${item.description ? html`<div class="desc"><bdi>${isolateNumbers(item.description)}</bdi></div>` : ''}
                  </td>
                  <td class="n">${ltr(formatQuantity(item.quantity))} <span class="muted">${item.unit}</span></td>
                  <td class="n">${ltr(formatPrice(item.unitPrice))}</td>
                  ${discounted ? html`<td class="n">${Number(item.discountPercent) > 0 ? ltr(`${trimDecimal(item.discountPercent)}%`) : ''}</td>` : ''}
                  <td class="n">${money(item.net)}</td>
                  <td class="n">${money(item.taxAmount)}<span class="en">${ltr(`${trimDecimal(item.taxRate)}%`)}</span></td>
                  <td class="n">${money(item.net + item.taxAmount)}</td>
                </tr>`
            )}
          </tbody>
        </table>
        <section class="foot">
          <div class="side">
            ${doc.qr ? html`<div class="qr">${raw(await qrSvg(doc.qr, { type: 'svg', margin: 0, errorCorrectionLevel: 'M' }))}</div>` : ''}
            ${words ? html`<p class="words">${words}</p>` : ''}
            ${both && words ? html`<p dir="ltr" style="text-align:end" class="muted">${amountInWords(doc.total, doc.currency, 'en')}</p>` : ''}
          </div>
          <table class="totals">
            <tbody>
              ${doc.discountTotal ? [row(L.subtotal, money(doc.subtotal)), row(L.discount, html`${money(-doc.discountTotal)}`)] : ''}
              ${doc.taxes.map((tax) => [
                row(tax.category === 'S' ? L.taxable : [tax.reason ?? L.taxableNone[0], L.taxableNone[1]], money(tax.taxable)),
                tax.category === 'S' ? row(taxName(tax), money(tax.tax)) : ''
              ])}
              ${doc.taxInBase ? row([`إجمالي الضريبة بعملة ${currencyLabel(doc.taxInBase.currency, 'ar')}`, `VAT in ${doc.taxInBase.currency}`], money(doc.taxInBase.amount, doc.taxInBase.currency)) : ''}
              ${row(L.total, html`${money(doc.total)}${unit}`, 'sum')}
              ${doc.paid && doc.paid.amount ? [row(L.paid, money(doc.paid.amount)), row(L.balance, money(doc.paid.balance))] : ''}
            </tbody>
          </table>
        </section>
        ${block(L.notes, doc.notes)}
        ${
          bank.iban || bank.bankName
            ? html`<div class="block">
                <h2>${line(L.bank)}</h2>
                <div>${[bank.bankName, bank.accountName].filter(Boolean).join('، ')}</div>
                ${bank.iban ? html`<div>${line(L.iban)}: ${ltr(bank.iban)}</div>` : ''}
              </div>`
            : ''
        }
        ${block(L.terms, doc.terms)}
        ${doc.signatures ? html`<section class="signs">${doc.signatures.map((sign) => html`<div>${line(sign)}</div>`)}</section>` : ''}
        ${settings.footer ? html`<footer class="footer">${settings.footer}</footer>` : ''}
      </body>
    </html>`;
  return page.toString();
}

export const dayFact = (label: Label, day: string | null) => (day ? [{ label, value: formatDay(day), ltr: true }] : []);
