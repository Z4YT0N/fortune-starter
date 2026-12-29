import 'server-only';
import { brand } from '@/config/brand';
import { formatDay } from '@/lib/dates';
import { html, raw } from '@/lib/html';
import { amountInWords, currencyLabel, formatAmount } from '@/lib/money';
import type { Party } from './columns';
import { documentFonts } from './fonts';
import { DOCUMENT_CSS, type Label } from './print';
import type { DocumentSettings } from './settings';

type Receipt = {
  kind: 'payment' | 'refund';
  number: string;
  paidOn: string;
  amount: number;
  currency: string;
  method: string;
  reference: string | null;
  invoiceNumber: string;
  seller: Party;
  buyer: Party;
  voided: boolean;
  logo: string | null;
};

const METHODS: Record<string, Label> = {
  cash: ['نقدًا', 'Cash'],
  bank_transfer: ['تحويل بنكي', 'Bank transfer'],
  card: ['بطاقة', 'Card'],
  cheque: ['شيك', 'Cheque'],
  online: ['دفع إلكتروني', 'Online payment']
};

/** Receipt voucher (سند قبض), or payment voucher (سند صرف) for money returned to the customer. */
export async function renderReceipt(receipt: Receipt, settings: DocumentSettings, options: { inlineFonts: boolean }): Promise<string> {
  const both = settings.language === 'bilingual';
  const line = ([ar, en]: Label) => (both ? html`${ar} <span class="muted" dir="ltr">${en}</span>` : html`${ar}`);
  const ltr = (value: string) => html`<bdi dir="ltr">${value}</bdi>`;
  const inwards = receipt.kind === 'payment';
  const title: Label = inwards ? ['سند قبض', 'Receipt voucher'] : ['سند صرف', 'Payment voucher'];
  const row = (label: Label, value: ReturnType<typeof html>) =>
    html`<tr>
      <td style="width:46mm" class="muted">${line(label)}</td>
      <td><b>${value}</b></td>
    </tr>`;
  return html`<!doctype html>
    <html lang="ar" dir="rtl" style="--brand:${brand.color}">
      <head>
        <meta charset="utf-8" />
        <title>${title[0]} ${receipt.number}</title>
        <style>
          ${raw(await documentFonts(options.inlineFonts))}${raw(DOCUMENT_CSS)}
        </style>
      </head>
      <body>
        ${receipt.voided ? html`<div class="mark" aria-hidden="true">ملغى</div>` : ''}
        <header class="head">
          <div class="company">
            ${receipt.logo ? html`<img src="${receipt.logo}" alt="" />` : ''}
            <div>
              <h2><bdi>${receipt.seller.name}</bdi></h2>
              ${both && receipt.seller.nameEn ? html`<div dir="ltr" style="text-align:end">${receipt.seller.nameEn}</div>` : ''}
            </div>
          </div>
          <div class="title">
            <h1>${title[0]}</h1>
            ${both ? html`<div dir="ltr" class="muted">${title[1]}</div>` : ''}
            <div class="number">${ltr(receipt.number)}</div>
          </div>
        </header>
        <table style="margin-top:6mm">
          <tbody>
            ${row(['التاريخ', 'Date'], ltr(formatDay(receipt.paidOn)))}
            ${row(inwards ? ['استلمنا من السادة', 'Received from'] : ['صرفنا إلى السادة', 'Paid to'], html`<bdi>${receipt.buyer.name}</bdi>`)}
            ${row(['مبلغًا وقدره', 'The amount of'], html`${ltr(formatAmount(receipt.amount, receipt.currency))} ${currencyLabel(receipt.currency, 'ar')}`)}
            ${row(['كتابةً', 'In words'], html`${amountInWords(receipt.amount, receipt.currency, 'ar')}`)}
            ${row(['وذلك عن', 'For'], html`${inwards ? 'الفاتورة' : 'مبلغ مردود عن الفاتورة'} ${ltr(receipt.invoiceNumber)}`)}
            ${row(['طريقة الدفع', 'Method'], html`${line(METHODS[receipt.method] ?? ['', ''])}`)}
            ${receipt.reference ? row(['المرجع', 'Reference'], html`<bdi>${receipt.reference}</bdi>`) : ''}
          </tbody>
        </table>
        <section class="signs">
          <div>${line(['المستلم', 'Received by'])}</div>
          <div>${line(['المحاسب', 'Accountant'])}</div>
        </section>
        ${settings.footer ? html`<footer class="footer">${settings.footer}</footer>` : ''}
      </body>
    </html>`.toString();
}
