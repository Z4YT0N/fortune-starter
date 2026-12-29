import { randomUUID } from 'node:crypto';
import { sql } from 'drizzle-orm';
import { beforeAll, describe, expect, it } from 'vitest';
import { calculateDocument, type DocumentInput } from '@/lib/money';
import type { Tx } from '@/core/db/client';
import { taxRates } from '@/core/documents/schema';
import { customers } from '@/modules/customers/schema';
import { invoiceBalances, invoiceLines, invoiceTaxes, invoices, payments } from '@/modules/invoicing/schema';
import { as, codeOf, DENIED, expectCode, newMember, newOrg, ownerQuery } from '@tests/integration/helpers';

/** These tests talk to the tables directly: they prove what the database guarantees by itself. */

type Org = Awaited<ReturnType<typeof newOrg>>;
let org: Org;
let customerId: string;
let taxRateId: string;

const seller = { name: 'شركة الاختبار', vatNumber: '310122393500003', city: 'الرياض' };
const buyer = { name: 'عميل', street: 'شارع', city: 'جدة' };

async function draft(tx: Tx, options: { kind?: 'invoice' | 'credit_note'; originalId?: string; input?: Partial<DocumentInput>; price?: string } = {}) {
  const input: DocumentInput = {
    currency: 'SAR',
    lines: [{ quantity: '1', unitPrice: options.price ?? '100', taxRate: '15', taxCategory: 'S' }],
    ...options.input
  };
  const totals = calculateDocument(input);
  const id = randomUUID();
  await tx.insert(invoices).values({
    id,
    orgId: org.orgId,
    kind: options.kind ?? 'invoice',
    taxType: 'standard',
    customerId,
    buyer,
    currency: input.currency,
    baseCurrency: 'SAR',
    discountType: input.discountType,
    discountValue: input.discountValue,
    subtotal: totals.subtotal,
    discountTotal: totals.discountTotal,
    taxableTotal: totals.taxableTotal,
    taxTotal: totals.taxTotal,
    total: totals.total,
    taxTotalBase: totals.taxTotalBase,
    totalBase: totals.totalBase,
    originalInvoiceId: options.originalId,
    creditReason: options.kind === 'credit_note' ? 'إرجاع' : null
  });
  await tx.insert(invoiceLines).values(
    input.lines.map((line, index) => ({
      orgId: org.orgId,
      invoiceId: id,
      position: index + 1,
      name: 'بند',
      unit: 'قطعة',
      quantity: line.quantity,
      unitPrice: line.unitPrice,
      discountPercent: line.discountPercent,
      taxRate: line.taxRate,
      taxCategory: line.taxCategory,
      taxReason: line.taxReason,
      taxRateId,
      ...totals.lines[index]
    }))
  );
  await tx.insert(invoiceTaxes).values(totals.taxes.map((tax) => ({ ...tax, orgId: org.orgId, invoiceId: id })));
  return id;
}

const issue = (tx: Tx, id: string, extra: Record<string, unknown> = {}) =>
  tx
    .update(invoices)
    .set({ status: 'issued', issuedAt: sql`date_trunc('second', now())`, seller, qr: 'qr', ...extra })
    .where(sql`id = ${id}`)
    .returning();

const issued = (options?: Parameters<typeof draft>[1]) => as(org, async (tx) => (await issue(tx, await draft(tx, options)))[0]);
const pay = (invoiceId: string, amount: number, kind: 'payment' | 'refund' = 'payment', who: { userId: string; orgId: string } = org) =>
  as(who, (tx) => tx.insert(payments).values({ orgId: org.orgId, invoiceId, amount, kind, currency: 'SAR', method: 'cash', paidOn: '2026-01-01' }).returning());
const balance = async (invoiceId: string) =>
  (
    await as(org, (tx) =>
      tx
        .select()
        .from(invoiceBalances)
        .where(sql`invoice_id = ${invoiceId}`)
    )
  )[0];

beforeAll(async () => {
  org = await newOrg();
  await as(org, async (tx) => {
    [{ id: customerId }] = await tx.insert(customers).values({ orgId: org.orgId, type: 'business', name: 'عميل' }).returning();
    [{ id: taxRateId }] = await tx.insert(taxRates).values({ orgId: org.orgId, name: 'أساسي', rate: '15', category: 'S', isDefault: true }).returning();
  });
});

describe('issuing', () => {
  it('numbers documents without gaps or duplicates when many are issued at once, with rollbacks between', async () => {
    const before = (await issued()).seq!;
    const results = await Promise.allSettled(
      Array.from({ length: 24 }, (_, index) =>
        as(org, async (tx) => {
          const [row] = await issue(tx, await draft(tx));
          if (index % 4 === 0) throw new Error('rolled back after taking a number');
          return row.seq!;
        })
      )
    );
    const numbers = results.flatMap((r) => (r.status === 'fulfilled' ? [r.value] : [])).toSorted((x, y) => x - y);
    expect(numbers).toEqual(Array.from({ length: 18 }, (_, index) => before + 1 + index));
  });

  it('keeps separate numbers per kind and one sequence over all tax documents', async () => {
    const invoice = await issued();
    const note = await issued({ kind: 'credit_note', originalId: invoice.id });
    expect(invoice.number).toMatch(/^INV-\d{4}-\d{5}$/);
    expect(note.number).toMatch(/^CN-\d{4}-\d{5}$/);
    expect(note.issueSeq).toBe(invoice.issueSeq! + 1);
  });

  it('needs the permission, whatever the application checked', async () => {
    const clerk = await newMember(org.orgId, ['invoices.read', 'invoices.write', 'customers.read']);
    const id = await as(clerk, (tx) => draft(tx));
    await expectCode(
      as(clerk, (tx) => issue(tx, id)),
      'forbidden'
    );
    const issuer = await newMember(org.orgId, ['invoices.read', 'invoices.write', 'invoices.issue']);
    expect(await as(issuer, (tx) => issue(tx, id))).toHaveLength(1);
  });

  it('does not accept a number, a time or a finished invoice from outside', async () => {
    const id = await as(org, (tx) => draft(tx));
    await expectCode(
      as(org, (tx) => issue(tx, id, { number: 'INV-1' })),
      'invoice_locked_field'
    );
    await expectCode(
      as(org, (tx) => issue(tx, id, { issuedAt: new Date('2020-01-01') })),
      'issue_time_invalid'
    );
    const source = await issued();
    await expectCode(
      as(org, (tx) =>
        tx.execute(sql`insert into invoices (org_id, tax_type, status, customer_id, buyer, currency, base_currency, subtotal, discount_total, taxable_total, tax_total, total, tax_total_base, total_base)
        select org_id, tax_type, 'issued', customer_id, buyer, currency, base_currency, subtotal, discount_total, taxable_total, tax_total, total, tax_total_base, total_base from invoices where id = ${source.id}`)
      ),
      'invoice_must_start_as_draft'
    );
  });

  it('refuses wrong figures, an empty document and missing parties', async () => {
    const wrong = [
      sql`update invoices set tax_total = tax_total + 1, total = total + 1, tax_total_base = tax_total_base + 1, total_base = total_base + 1`,
      sql`update invoice_lines set net = net - 1`,
      sql`update invoice_taxes set tax = tax - 1`,
      sql`delete from invoice_taxes`
    ];
    for (const statement of wrong) {
      const code = await codeOf(
        as(org, async (tx) => {
          const id = await draft(tx);
          const column = statement.queryChunks.length && JSON.stringify(statement).includes('update invoices') ? 'id' : 'invoice_id';
          await tx.execute(sql`${statement} where ${sql.identifier(column)} = ${id}`);
          return issue(tx, id);
        })
      );
      expect(code).toBe('totals_mismatch');
    }
    const without = (extra: Record<string, unknown>) => as(org, async (tx) => issue(tx, await draft(tx), extra));
    await expectCode(without({ seller: { name: 'x', city: 'y' } }), 'seller_incomplete');
    await expectCode(without({ buyer: { name: 'x' } }), 'buyer_incomplete');
    await expectCode(without({ qr: null }), 'qr_invalid');
    await expectCode(
      as(org, async (tx) => {
        const id = await draft(tx);
        await tx.delete(invoiceLines).where(sql`invoice_id = ${id}`);
        return issue(tx, id);
      }),
      'document_empty'
    );
  });

  it('refuses amounts in the currency of the books that were moved between VAT groups', async () => {
    const lines: DocumentInput['lines'] = [
      { quantity: '1', unitPrice: '1', taxRate: '15', taxCategory: 'S' },
      { quantity: '1', unitPrice: '1', taxRate: '0', taxCategory: 'Z', taxReason: 'x' }
    ];
    await expectCode(
      as(org, async (tx) => {
        const id = await draft(tx, { input: { lines } });
        await tx.execute(sql`update invoice_taxes set taxable_base = taxable_base + case when rate = 0 then 1 else -1 end where invoice_id = ${id}`);
        return issue(tx, id);
      }),
      'totals_mismatch'
    );
  });

  it('accepts what the calculator produces: discounts, several VAT groups, other currencies', async () => {
    const lines: DocumentInput['lines'] = [
      { quantity: '3.5', unitPrice: '19.99', discountPercent: '12.5', taxRate: '15', taxCategory: 'S' },
      { quantity: '7', unitPrice: '0.3333', taxRate: '15', taxCategory: 'S' },
      { quantity: '1', unitPrice: '10.01', taxRate: '0', taxCategory: 'Z', taxReason: 'x' }
    ];
    for (const discountValue of ['0', '3.33', '7.77', '50']) {
      expect((await issued({ input: { lines, discountValue } })).status).toBe('issued');
      expect((await issued({ input: { lines, discountValue, discountType: 'amount' } })).status).toBe('issued');
    }
  });
});

describe('an issued invoice', () => {
  it('cannot be changed or deleted, by the app or by the owner of the database', async () => {
    const { id } = await issued();
    const attempts = [
      sql`update invoices set notes = 'x' where id = ${id}`,
      sql`update invoices set status = 'draft' where id = ${id}`,
      sql`delete from invoices where id = ${id}`,
      sql`update invoice_lines set name = 'x' where invoice_id = ${id}`,
      sql`delete from invoice_lines where invoice_id = ${id}`,
      sql`delete from invoice_taxes where invoice_id = ${id}`
    ];
    for (const attempt of attempts)
      await expectCode(
        as(org, (tx) => tx.execute(attempt)),
        'invoice_issued'
      );
    await expectCode(ownerQuery('update invoices set total = 1 where id = $1', [id]), 'invoice_issued');
    await expectCode(ownerQuery('delete from invoice_lines where invoice_id = $1', [id]), 'invoice_issued');
  });

  it('rejects a line added while it is being issued', async () => {
    const id = await as(org, (tx) => draft(tx));
    let issuedNow = () => {};
    const afterIssue = new Promise<void>((resolve) => (issuedNow = resolve));
    const issuing = as(org, async (tx) => {
      await issue(tx, id);
      issuedNow();
      await new Promise((resolve) => setTimeout(resolve, 300));
    });
    await afterIssue;
    const addLine = codeOf(
      as(org, (other) =>
        other.execute(sql`insert into invoice_lines (org_id, invoice_id, position, name, quantity, unit, unit_price, discount_amount, net, tax_rate, tax_category, tax_amount, tax_rate_id)
          values (${org.orgId}, ${id}, 9, 'x', 1, 'x', 1, 0, 100, 15, 'S', 15, ${taxRateId})`)
      )
    );
    await issuing;
    expect(await addLine).toBe('invoice_issued');
  });

  it('keeps its counter: no reset, no manual number', async () => {
    await expectCode(
      as(org, (tx) => tx.execute(sql`update document_counters set last_number = 0`)),
      DENIED
    );
    await expectCode(ownerQuery('update document_counters set last_number = 0 where org_id = $1', [org.orgId]), 'counter_locked');
    await expectCode(ownerQuery('delete from document_counters where org_id = $1', [org.orgId]), 'counter_locked');
    await as(org, (tx) => tx.execute(sql`update document_counters set prefix = 'A-', with_year = false, padding = 3 where kind = 'invoice'`));
    expect((await issued()).number).toMatch(/^A-\d{3,}$/);
  });
});

describe('payments', () => {
  it('move an invoice from unpaid to partial to paid', async () => {
    const { id } = await issued(); // 115.00
    expect(await balance(id)).toMatchObject({ paid: 0, balance: 11500, paymentStatus: 'unpaid' });
    const [first] = await pay(id, 5000);
    expect(first.number).toMatch(/^RV-/);
    expect(await balance(id)).toMatchObject({ paid: 5000, balance: 6500, paymentStatus: 'partial' });
    await expectCode(pay(id, 6501), 'payment_exceeds_balance');
    await pay(id, 6500);
    expect(await balance(id)).toMatchObject({ balance: 0, paymentStatus: 'paid' });
    await expectCode(pay(id, 1), 'payment_exceeds_balance');
  });

  it('cannot together exceed the invoice when recorded at the same moment', async () => {
    const { id } = await issued();
    const results = await Promise.all(Array.from({ length: 6 }, () => codeOf(pay(id, 5000))));
    expect(results.filter((code) => code === 'no error')).toHaveLength(2);
    expect(await balance(id)).toMatchObject({ paid: 10000, balance: 1500 });
  });

  it('are voided once, never edited or deleted', async () => {
    const { id } = await issued();
    const [payment] = await pay(id, 5000);
    const change = (statement: ReturnType<typeof sql>) => as(org, (tx) => tx.execute(sql`${statement} where id = ${payment.id}`));
    await expectCode(change(sql`update payments set amount = 1`), 'payment_locked');
    await expectCode(change(sql`update payments set voided_at = now()`), 'payment_locked');
    await expectCode(change(sql`update payments set voided_at = now(), void_reason = 'خطأ', amount = 1`), 'payment_locked');
    await expectCode(ownerQuery('delete from payments where id = $1', [payment.id]), 'payment_locked');
    await change(sql`update payments set voided_at = now(), void_reason = 'خطأ في المبلغ'`);
    expect(await balance(id)).toMatchObject({ paid: 0, paymentStatus: 'unpaid' });
    await expectCode(change(sql`update payments set voided_at = now(), void_reason = 'مرة أخرى'`), 'payment_locked');
  });

  it('need an issued invoice, the same currency and the permission', async () => {
    const id = await as(org, (tx) => draft(tx));
    await expectCode(pay(id, 100), 'payment_invoice_invalid');
    const invoice = await issued();
    await expectCode(
      as(org, (tx) =>
        tx.insert(payments).values({ orgId: org.orgId, invoiceId: invoice.id, amount: 1, currency: 'USD', method: 'cash', paidOn: '2026-01-01' })
      ),
      'payment_currency'
    );
    const reader = await newMember(org.orgId, ['invoices.read']);
    await expectCode(pay(invoice.id, 100, 'payment', reader), DENIED);
  });
});

describe('credit notes', () => {
  it('reduce the balance, and never exceed the invoice in total', async () => {
    const { id } = await issued({ price: '100' });
    await issued({ kind: 'credit_note', originalId: id, price: '40' });
    expect(await balance(id)).toMatchObject({ credited: 4600, balance: 6900, paymentStatus: 'unpaid' });
    await expectCode(issued({ kind: 'credit_note', originalId: id, price: '60.01' }), 'credit_exceeds_invoice');
    await issued({ kind: 'credit_note', originalId: id, price: '60' });
    expect(await balance(id)).toMatchObject({ balance: 0, paymentStatus: 'credited' });
  });

  it('cannot both take the last amount when issued at the same moment', async () => {
    const { id } = await issued();
    const codes = await Promise.all([1, 2, 3].map(() => codeOf(issued({ kind: 'credit_note', originalId: id, price: '60' }))));
    expect(codes.toSorted()).toEqual(['credit_exceeds_invoice', 'credit_exceeds_invoice', 'no error']);
  });

  it('that take everything still have to be right in every figure', async () => {
    const { id } = await issued();
    const forged = (statement: ReturnType<typeof sql>) =>
      as(org, async (tx) => {
        const note = await draft(tx, { kind: 'credit_note', originalId: id });
        await tx.execute(sql`${statement} where invoice_id = ${note}`);
        return issue(tx, note);
      });
    await expectCode(forged(sql`update invoice_lines set tax_rate = 0, tax_category = 'Z', tax_amount = 0`), 'credit_outdated');
    await expectCode(forged(sql`update invoice_lines set quantity = 2, discount_amount = 10000`), 'totals_mismatch');
    await expectCode(forged(sql`update invoice_taxes set tax = tax - 1`), 'credit_outdated');
  });

  it('cannot credit VAT that was not charged', async () => {
    const zero = [{ quantity: '1', unitPrice: '100', taxRate: '0', taxCategory: 'Z' as const, taxReason: 'x' }];
    const { id } = await issued({ input: { lines: zero } });
    await expectCode(issued({ kind: 'credit_note', originalId: id, price: '50' }), 'credit_exceeds_invoice');
  });

  it('on a paid invoice allow a refund up to the credit, and protect the payment behind it', async () => {
    const { id } = await issued();
    const [payment] = await pay(id, 11500);
    await expectCode(pay(id, 100, 'refund'), 'refund_exceeds_credit');
    await issued({ kind: 'credit_note', originalId: id, price: '40' });
    expect(await balance(id)).toMatchObject({ balance: -4600, paymentStatus: 'overpaid' });
    await expectCode(pay(id, 4601, 'refund'), 'refund_exceeds_credit');
    await pay(id, 4600, 'refund');
    expect(await balance(id)).toMatchObject({ balance: 0, paid: 6900, paymentStatus: 'paid' });
    await expectCode(
      as(org, (tx) => tx.execute(sql`update payments set voided_at = now(), void_reason = 'x' where id = ${payment.id}`)),
      'payment_funds_refund'
    );
  });

  it('need their own permission', async () => {
    const { id } = await issued();
    const issuer = await newMember(org.orgId, ['invoices.read', 'invoices.write', 'invoices.issue']);
    const note = await as(issuer, (tx) => draft(tx, { kind: 'credit_note', originalId: id }));
    await expectCode(
      as(issuer, (tx) => issue(tx, note)),
      'forbidden'
    );
  });
});
