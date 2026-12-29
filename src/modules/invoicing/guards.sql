-- Row locks are FOR NO KEY UPDATE: strong enough to serialise, and compatible with the lock a foreign
-- key check takes, so two credit notes for one invoice wait for each other instead of deadlocking.

-- True when a credit note takes exactly what earlier ones left of its invoice, group by group. Such a note may differ
-- from the usual rounding by a unit, because it has to end at zero: see credit.ts. Its lines still have to add up.
create function app.closes_invoice(note public.invoices) returns boolean language sql stable security definer set search_path = ''
as $$
  select not exists (
    select 1
    from (select o.category, o.rate, o.reason_code,
            o.taxable - coalesce(sum(x.taxable), 0) as taxable, o.tax - coalesce(sum(x.tax), 0) as tax,
            o.taxable_base - coalesce(sum(x.taxable_base), 0) as taxable_base, o.tax_base - coalesce(sum(x.tax_base), 0) as tax_base
          from public.invoice_taxes o
          left join (public.invoice_taxes x join public.invoices n on n.id = x.invoice_id and n.status = 'issued' and n.original_invoice_id = note.original_invoice_id)
            on x.category = o.category and x.rate = o.rate and x.reason_code = o.reason_code
          where o.invoice_id = note.original_invoice_id
          group by o.category, o.rate, o.reason_code, o.taxable, o.tax, o.taxable_base, o.tax_base) rest
    full join (select * from public.invoice_taxes t where t.invoice_id = note.id) mine
      on mine.category = rest.category and mine.rate = rest.rate and mine.reason_code = rest.reason_code
    where coalesce(mine.taxable, 0) <> coalesce(rest.taxable, 0) or coalesce(mine.tax, 0) <> coalesce(rest.tax, 0)
      or coalesce(mine.taxable_base, 0) <> coalesce(rest.taxable_base, 0) or coalesce(mine.tax_base, 0) <> coalesce(rest.tax_base, 0)
  )
  and (select count(*) > 0 and sum(l.net) = note.subtotal and bool_and(l.net = round(l.quantity * l.unit_price * power(10::numeric, app.currency_exponent(note.currency))) - l.discount_amount)
       from public.invoice_lines l where l.invoice_id = note.id)
  and (select sum(t.taxable) = note.taxable_total and sum(t.tax) = note.tax_total and sum(t.tax_base) = note.tax_total_base
         and sum(t.taxable_base) + sum(t.tax_base) = note.total_base
       from public.invoice_taxes t where t.invoice_id = note.id)
  and note.subtotal - note.discount_total = note.taxable_total and note.taxable_total + note.tax_total = note.total
$$;
--> statement-breakpoint

-- Life of an invoice or credit note: inserted as a draft, issued once, then frozen.
create function app.guard_invoice() returns trigger language plpgsql security definer set search_path = ''
as $$
declare original public.invoices; org public.organisations; taken record;
begin
  if tg_op = 'DELETE' then
    if old.status <> 'draft' then perform app.fail('invoice_issued'); end if;
    return old;
  end if;

  if tg_op = 'UPDATE' then
    if old.status <> 'draft' then perform app.fail('invoice_issued'); end if;
    if new.id <> old.id or new.org_id <> old.org_id or new.kind <> old.kind
      or new.original_invoice_id is distinct from old.original_invoice_id then perform app.fail('invoice_locked_field'); end if;
  end if;

  -- The database gives these out. Nobody may supply them.
  if new.seq is not null or new.number is not null or new.issue_seq is not null
    or new.issue_date is not null or new.issued_by is not null then perform app.fail('invoice_locked_field'); end if;

  if new.status = 'draft' then
    if new.issued_at is not null or new.seller is not null or new.bank is not null or new.qr is not null then perform app.fail('invoice_locked_field'); end if;
    return new;
  end if;
  if tg_op = 'INSERT' then perform app.fail('invoice_must_start_as_draft'); end if;

  -- Issuing.
  if not app.can(case when new.kind = 'credit_note' then 'invoices.credit' else 'invoices.issue' end) then
    perform app.fail('forbidden');
  end if;
  select * into org from public.organisations o where o.id = new.org_id;
  -- The application signs the QR with the transaction's own clock, so an issue time cannot be chosen.
  if new.issued_at is distinct from date_trunc('second', now()) then perform app.fail('issue_time_invalid'); end if;
  if new.base_currency <> org.base_currency then perform app.fail('totals_mismatch'); end if;
  if coalesce(new.seller ->> 'name', '') = '' or coalesce(new.seller ->> 'city', '') = '' then perform app.fail('seller_incomplete'); end if;
  if coalesce(new.seller ->> 'vatNumber', '') = '' then
    -- A company that is not registered for VAT may not charge it.
    if new.tax_total <> 0 then perform app.fail('seller_incomplete'); end if;
  elsif coalesce(new.qr, '') = '' or length(new.qr) > 700 then
    perform app.fail('qr_invalid');
  end if;
  if coalesce(new.buyer ->> 'name', '') = ''
    or (new.tax_type = 'standard' and (coalesce(new.buyer ->> 'street', '') = '' or coalesce(new.buyer ->> 'city', '') = ''))
  then perform app.fail('buyer_incomplete'); end if;
  if new.kind = 'invoice' then
    perform app.check_invoice_totals(new);
  else
    -- Locks the invoice, so credit notes and payments for it are settled one at a time.
    select * into original from public.invoices i where i.org_id = new.org_id and i.id = new.original_invoice_id for no key update;
    if not coalesce(app.closes_invoice(new), false) then perform app.check_invoice_totals(new); end if;
    if original.kind <> 'invoice' or original.status <> 'issued' or original.currency <> new.currency
      or original.customer_id <> new.customer_id or original.exchange_rate <> new.exchange_rate then perform app.fail('credit_invalid'); end if;
    if coalesce(new.credit_reason, '') = '' then perform app.fail('credit_reason_missing'); end if;
    if exists (
      select 1
      from public.invoice_taxes mine
      left join public.invoice_taxes o on o.invoice_id = original.id and o.category = mine.category and o.rate = mine.rate and o.reason_code = mine.reason_code
      left join lateral (
        select sum(x.taxable) as taxable, sum(x.tax) as tax from public.invoice_taxes x
        join public.invoices n on n.id = x.invoice_id
        where n.original_invoice_id = original.id and n.status = 'issued'
          and x.category = mine.category and x.rate = mine.rate and x.reason_code = mine.reason_code
      ) done on true
      where mine.invoice_id = new.id
        and (o.taxable is null or mine.taxable + coalesce(done.taxable, 0) > o.taxable or mine.tax + coalesce(done.tax, 0) > o.tax)
    ) then perform app.fail('credit_exceeds_invoice'); end if;
  end if;

  select * into taken from app.take_number(new.org_id, new.kind, case when new.kind = 'credit_note' then 'CN-' else 'INV-' end);
  new.seq := taken.seq;
  new.number := taken.number;
  select t.seq into new.issue_seq from app.take_number(new.org_id, 'tax_document', '') t;
  new.issue_date := (new.issued_at at time zone org.timezone)::date;
  new.issued_by := app.user_id();
  return new;
end $$;
--> statement-breakpoint
create trigger invoices_guard before insert or update or delete on invoices for each row execute function app.guard_invoice();
--> statement-breakpoint

-- Lines and tax rows change only while their document is a draft. Taking the document's lock first means
-- an edit that races with issuing waits, then fails.
create function app.guard_invoice_child() returns trigger language plpgsql security definer set search_path = ''
as $$
declare parent_status text; row_org uuid; row_invoice uuid;
begin
  if tg_op = 'DELETE' then row_org := old.org_id; row_invoice := old.invoice_id;
  else row_org := new.org_id; row_invoice := new.invoice_id; end if;
  if tg_op = 'UPDATE' and (new.invoice_id <> old.invoice_id or new.org_id <> old.org_id) then perform app.fail('invoice_locked_field'); end if;
  select i.status into parent_status from public.invoices i where i.org_id = row_org and i.id = row_invoice for no key update;
  -- No parent: a draft is being deleted and its rows go with it.
  if parent_status is not null and parent_status <> 'draft' then perform app.fail('invoice_issued'); end if;
  return case when tg_op = 'DELETE' then old else new end;
end $$;
--> statement-breakpoint
create trigger invoice_lines_guard before insert or update or delete on invoice_lines for each row execute function app.guard_invoice_child();
--> statement-breakpoint
create trigger invoice_taxes_guard before insert or update or delete on invoice_taxes for each row execute function app.guard_invoice_child();
--> statement-breakpoint

-- Payments and refunds. The invoice is locked before its balance is read, so two payments recorded at the
-- same moment cannot both take the last riyal.
create function app.guard_payment() returns trigger language plpgsql security definer set search_path = ''
as $$
declare inv public.invoices; due bigint; paid bigint; taken record;
begin
  if tg_op = 'DELETE' then perform app.fail('payment_locked'); end if;
  if tg_op = 'UPDATE' and (
    old.voided_at is not null or new.voided_at is null or coalesce(trim(new.void_reason), '') = ''
    or to_jsonb(new) - '{voided_at,voided_by,void_reason}'::text[] <> to_jsonb(old) - '{voided_at,voided_by,void_reason}'::text[]
  ) then perform app.fail('payment_locked'); end if;

  select * into inv from public.invoices i where i.org_id = new.org_id and i.id = new.invoice_id for no key update;
  if inv.id is null or inv.kind <> 'invoice' or inv.status <> 'issued' then perform app.fail('payment_invoice_invalid'); end if;
  if new.currency <> inv.currency then perform app.fail('payment_currency'); end if;
  select inv.total - coalesce(sum(n.total), 0) into due from public.invoices n where n.original_invoice_id = inv.id and n.status = 'issued';
  select coalesce(sum(case when p.kind = 'refund' then -p.amount else p.amount end), 0) into paid
    from public.payments p where p.invoice_id = inv.id and p.voided_at is null;

  if tg_op = 'UPDATE' then
    -- Voiding a payment that a refund was paid out of would leave the refund unfunded.
    if new.kind = 'payment' and paid - new.amount < 0 then perform app.fail('payment_funds_refund'); end if;
    new.voided_at := now();
    new.voided_by := app.user_id();
    return new;
  end if;

  if new.voided_at is not null or new.seq is not null or new.number is not null then perform app.fail('payment_locked'); end if;
  if new.kind = 'payment' and paid + new.amount > due then perform app.fail('payment_exceeds_balance'); end if;
  if new.kind = 'refund' and paid - new.amount < due then perform app.fail('refund_exceeds_credit'); end if;
  select * into taken from app.take_number(new.org_id, 'receipt', 'RV-');
  new.seq := taken.seq;
  new.number := taken.number;
  new.created_by := app.user_id();
  return new;
end $$;
--> statement-breakpoint
create trigger payments_guard before insert or update or delete on payments for each row execute function app.guard_payment();
--> statement-breakpoint

-- What a gateway received is a fact. The app may only note that somebody dealt with it.
revoke update, delete on gateway_receipts from app_user;
--> statement-breakpoint
grant update (handled_at, handled_by) on gateway_receipts to app_user;
--> statement-breakpoint

-- Amounts in the books are in this currency. It stays once there are issued documents.
create function app.guard_base_currency() returns trigger language plpgsql security definer set search_path = ''
as $$
begin
  if exists (select 1 from public.invoices i where i.org_id = new.id and i.status = 'issued') then perform app.fail('base_currency_locked'); end if;
  return new;
end $$;
--> statement-breakpoint
create trigger organisations_base_currency before update of base_currency on organisations for each row
  when (new.base_currency <> old.base_currency) execute function app.guard_base_currency();
