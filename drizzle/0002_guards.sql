-- src/core/db/guards.sql
-- Runs after the tables exist. Rules that must hold even when application code is wrong.

-- Views and tables created by the first migration predate nothing, but be explicit about privileges
-- the app must not have.
revoke insert, delete on organisations from app_user;
--> statement-breakpoint
revoke update, delete on audit_log from app_user;
--> statement-breakpoint
revoke insert, update, delete on document_counters from app_user;
--> statement-breakpoint
grant insert (org_id, kind, prefix, with_year, padding), update (prefix, with_year, padding) on document_counters to app_user;
--> statement-breakpoint
revoke insert, update, delete on members from app_user;
--> statement-breakpoint
-- Who a membership belongs to never changes.
grant update (role_id, status, updated_at) on members to app_user;
--> statement-breakpoint
revoke update, delete on invitations from app_user;
--> statement-breakpoint
grant update (token_hash, invited_by, expires_at, revoked_at) on invitations to app_user;
--> statement-breakpoint

-- Audit log: append only, for everyone.
create function app.reject_change() returns trigger language plpgsql set search_path = ''
as $$ begin perform app.fail(tg_argv[0]); return null; end $$;
--> statement-breakpoint
create trigger audit_log_append_only before update or delete on audit_log
  for each row execute function app.reject_change('audit_append_only');
--> statement-breakpoint

-- Counters: only ever increase.
create function app.guard_counter() returns trigger language plpgsql set search_path = ''
as $$
begin
  if tg_op = 'DELETE' then perform app.fail('counter_locked'); end if;
  if new.last_number < old.last_number or new.org_id <> old.org_id or new.kind <> old.kind then
    perform app.fail('counter_locked');
  end if;
  return new;
end $$;
--> statement-breakpoint
create trigger document_counters_guard before update or delete on document_counters
  for each row execute function app.guard_counter();
--> statement-breakpoint

-- Takes the next number of a document kind. The counter row stays locked until the transaction ends, so
-- two documents can never share a number, and a rollback gives the number back: no gaps. Called from
-- triggers only; the app has no right to execute it.
create function app.take_number(org uuid, doc_kind text, default_prefix text, out seq bigint, out number text)
language plpgsql security definer set search_path = ''
as $$
declare c public.document_counters; tz text;
begin
  insert into public.document_counters as d (org_id, kind, prefix, last_number)
  values (org, doc_kind, default_prefix, 1)
  on conflict (org_id, kind) do update set last_number = d.last_number + 1
  returning * into c;
  select o.timezone into tz from public.organisations o where o.id = org;
  seq := c.last_number;
  number := c.prefix
    || case when c.with_year then to_char(now() at time zone tz, 'YYYY') || '-' else '' end
    || lpad(seq::text, greatest(c.padding, length(seq::text)), '0');
end $$;
--> statement-breakpoint

-- An organisation always keeps at least one active owner. The organisation row is locked first, so two
-- owners cannot remove each other at the same moment.
create function app.lock_member_org() returns trigger language plpgsql security definer set search_path = ''
as $$ begin perform 1 from public.organisations o where o.id = old.org_id for no key update; return case when tg_op = 'DELETE' then old else new end; end $$;
--> statement-breakpoint
create function app.require_owner() returns trigger language plpgsql security definer set search_path = ''
as $$
begin
  if not exists (
    select 1 from public.members m join public.roles r on r.id = m.role_id
    where m.org_id = old.org_id and m.status = 'active' and r.is_owner
  ) then perform app.fail('last_owner'); end if;
  return null;
end $$;
--> statement-breakpoint
create trigger members_lock_org before update or delete on members for each row execute function app.lock_member_org();
--> statement-breakpoint
create trigger members_require_owner after update or delete on members for each row execute function app.require_owner();
--> statement-breakpoint
create unique index roles_one_owner_per_org on roles (org_id) where is_owner;
--> statement-breakpoint
create function app.guard_role() returns trigger language plpgsql set search_path = ''
as $$ begin if new.is_owner <> old.is_owner or new.org_id <> old.org_id then perform app.fail('role_locked'); end if; return new; end $$;
--> statement-breakpoint
create trigger roles_guard before update on roles for each row execute function app.guard_role();
--> statement-breakpoint

-- An invitation changes in two ways: it is withdrawn, or sent again by somebody who then answers for it.
create function app.guard_invitation() returns trigger language plpgsql set search_path = ''
as $$
begin
  if old.accepted_at is not null or old.revoked_at is not null then perform app.fail('invitation_invalid'); end if;
  if new.invited_by is distinct from old.invited_by and new.invited_by is distinct from app.user_id() then perform app.fail('invitation_invalid'); end if;
  return new;
end $$;
--> statement-breakpoint
create trigger invitations_guard before update on invitations for each row execute function app.guard_invitation();
--> statement-breakpoint

-- Creates an organisation with its owner role and makes the current user the owner.
create function app.create_organisation(org_name text, org_name_en text) returns uuid
language plpgsql security definer set search_path = ''
as $$
declare new_org uuid; owner_role uuid;
begin
  if not exists (select 1 from public.users u where u.id = app.user_id() and u.email_verified) then
    perform app.fail('forbidden');
  end if;
  insert into public.organisations (name, name_en) values (org_name, org_name_en) returning id into new_org;
  insert into public.roles (org_id, name, name_en, is_owner) values (new_org, 'المالك', 'Owner', true) returning id into owner_role;
  insert into public.members (org_id, user_id, role_id) values (new_org, app.user_id(), owner_role);
  return new_org;
end $$;
--> statement-breakpoint

-- May this person open a session? They need an active membership, or an invitation waiting for their address.
create function app.may_sign_in(account uuid) returns boolean
language sql stable security definer set search_path = ''
as $$
  select exists (select 1 from public.members m where m.user_id = account and m.status = 'active')
    or exists (select 1 from public.invitations i join public.users u on u.email = i.email
               where u.id = account and i.accepted_at is null and i.revoked_at is null and i.expires_at > now())
$$;
--> statement-breakpoint

-- What an invitation link may show before anyone has signed in. Nothing else about the organisation.
create function app.invitation_preview(hash text)
returns table (email text, name text, org_name text, org_name_en text, has_account boolean)
language sql stable security definer set search_path = ''
as $$
  select i.email, i.name, o.name, o.name_en, exists (select 1 from public.users u where u.email = i.email)
  from public.invitations i join public.organisations o on o.id = i.org_id
  where i.token_hash = hash and i.accepted_at is null and i.revoked_at is null and i.expires_at > now()
$$;
--> statement-breakpoint

-- Turns an invitation into a membership for the current user. Single use: the row is locked and marked in
-- the same transaction. The inviter must still have the right to make this invitation.
create function app.accept_invitation(hash text) returns uuid
language plpgsql security definer set search_path = ''
as $$
declare inv public.invitations; me public.users; existing public.members; allowed boolean;
begin
  select * into inv from public.invitations i where i.token_hash = hash for update;
  if not found or inv.revoked_at is not null or inv.accepted_at is not null or inv.expires_at <= now() then
    perform app.fail('invitation_invalid');
  end if;
  select * into me from public.users u where u.id = app.user_id();
  if not found or not me.email_verified or lower(me.email) <> lower(inv.email) then
    perform app.fail('invitation_wrong_account');
  end if;

  select * into existing from public.members m where m.org_id = inv.org_id and m.user_id = me.id;
  if inv.invited_by is not null then
    perform set_config('app.org_id', inv.org_id::text, true), set_config('app.user_id', inv.invited_by::text, true);
    allowed := app.can('members.manage') and app.covers_role(inv.role_id);
    perform set_config('app.user_id', me.id::text, true);
    if not allowed then perform app.fail('invitation_invalid'); end if;
  end if;

  -- Whoever was disabled comes back through the members list, never through an old link.
  if existing.id is not null then perform app.fail(case when existing.status = 'active' then 'already_member' else 'account_disabled' end); end if;
  insert into public.members (org_id, user_id, role_id) values (inv.org_id, me.id, inv.role_id);
  update public.invitations set accepted_at = now() where id = inv.id;
  return inv.org_id;
end $$;
--> statement-breakpoint
grant execute on function app.create_organisation(text, text), app.may_sign_in(uuid), app.invitation_preview(text), app.accept_invitation(text) to app_user;
--> statement-breakpoint

-- src/core/documents/guards.sql
-- Shared arithmetic for priced documents. The same rules as src/lib/money/calculate.ts, restated in SQL
-- so that a document with wrong figures cannot be issued whatever code produced it.

create function app.currency_exponent(currency text) returns integer language sql immutable set search_path = ''
as $$ select case when currency in ('KWD', 'BHD', 'OMR', 'JOD', 'TND', 'IQD', 'LYD') then 3
                  when currency in ('JPY', 'KRW') then 0 else 2 end $$;
--> statement-breakpoint
grant execute on function app.currency_exponent(text) to app_user;
--> statement-breakpoint

-- Raises `totals_mismatch` unless the lines, tax groups and totals of an invoice agree.
create function app.check_invoice_totals(inv public.invoices) returns void language plpgsql security definer set search_path = ''
as $$
declare minor numeric := power(10::numeric, app.currency_exponent(inv.currency));
        to_base numeric := inv.exchange_rate * power(10::numeric, app.currency_exponent(inv.base_currency) - app.currency_exponent(inv.currency));
        lines_net bigint; line_count integer; bad integer;
begin
  select count(*), coalesce(sum(l.net), 0),
    count(*) filter (where l.net <> round(l.quantity * l.unit_price * minor) - l.discount_amount
      or l.discount_amount <> round(round(l.quantity * l.unit_price * minor) * l.discount_percent / 100)
      or l.tax_amount <> round(l.net * l.tax_rate / 100))
  into line_count, lines_net, bad from public.invoice_lines l where l.invoice_id = inv.id;

  if line_count = 0 then perform app.fail('document_empty'); end if;
  if bad > 0 or lines_net <> inv.subtotal
    or inv.discount_total <> (case when inv.discount_type = 'percent' then round(inv.subtotal * inv.discount_value / 100) else round(inv.discount_value * minor) end)
    or inv.taxable_total <> inv.subtotal - inv.discount_total
    or inv.total <> inv.taxable_total + inv.tax_total
    or inv.total_base <> round(inv.taxable_total * to_base) + inv.tax_total_base
  then perform app.fail('totals_mismatch'); end if;

  -- Every group of lines has one tax row with its share of the discount, and its VAT is the rounded product of
  -- taxable amount and rate.
  select count(*) into bad
  from (
    -- The discount by largest remainder, a tie to the group that comes first: allocate() in calculate.ts.
    select p.*, p.part + case when row_number() over (order by p.rest desc, p.first_line) <= inv.discount_total - sum(p.part) over () then 1 else 0 end as discount
    from (select n.*, coalesce(div(inv.discount_total * n.net, nullif(inv.subtotal, 0)), 0) as part, coalesce(mod(inv.discount_total * n.net, nullif(inv.subtotal, 0)), 0) as rest
          from (select l.tax_category, l.tax_rate, coalesce(l.tax_reason_code, '') as reason_code, sum(l.net) as net, min(l.position) as first_line
                from public.invoice_lines l where l.invoice_id = inv.id group by 1, 2, 3) n) p
  ) g
  full join (select * from public.invoice_taxes x where x.invoice_id = inv.id) t
    on t.category = g.tax_category and t.rate = g.tax_rate and t.reason_code = g.reason_code
  where g.net is null or t.taxable is null
    or t.taxable <> g.net - g.discount
    or t.tax <> round(t.taxable * t.rate / 100)
    or abs(t.taxable_base - t.taxable * to_base) >= 2
    or t.tax_base <> round(t.tax * to_base);
  if bad > 0 or (select sum(t.taxable) <> inv.taxable_total or sum(t.tax) <> inv.tax_total or sum(t.tax_base) <> inv.tax_total_base
                 or sum(t.taxable_base) <> inv.total_base - inv.tax_total_base
                 from public.invoice_taxes t where t.invoice_id = inv.id)
  then perform app.fail('totals_mismatch'); end if;
end $$;
--> statement-breakpoint

-- src/modules/invoicing/guards.sql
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
--> statement-breakpoint

-- src/modules/quotations/guards.sql
alter table quotations add constraint quotations_converted_invoice_fk
  foreign key (org_id, converted_invoice_id) references invoices (org_id, id) on delete set null (converted_invoice_id);
--> statement-breakpoint

-- Numbers a new quotation, and locks one that has become an invoice.
create function app.guard_quotation() returns trigger language plpgsql security definer set search_path = ''
as $$
declare taken record; free text[] := '{converted_invoice_id,updated_at,search_text}';
begin
  if tg_op = 'INSERT' then
    if new.seq is not null or new.number is not null or new.converted_invoice_id is not null then perform app.fail('quotation_locked'); end if;
    select * into taken from app.take_number(new.org_id, 'quotation', 'QUO-');
    new.seq := taken.seq;
    new.number := taken.number;
    return new;
  end if;
  if tg_op = 'DELETE' then
    if old.status <> 'draft' or old.converted_invoice_id is not null then perform app.fail('quotation_locked'); end if;
    return old;
  end if;
  if new.seq <> old.seq or new.number <> old.number or new.org_id <> old.org_id then perform app.fail('quotation_locked'); end if;
  -- A converted quotation only changes when its draft invoice is deleted, which clears the link.
  if old.converted_invoice_id is not null and (
    new.converted_invoice_id is not null
    or exists (select 1 from public.invoices i where i.id = old.converted_invoice_id)
    or to_jsonb(new) - free <> to_jsonb(old) - free
  ) then perform app.fail('quotation_locked'); end if;
  return new;
end $$;
--> statement-breakpoint
create trigger quotations_guard before insert or update or delete on quotations for each row execute function app.guard_quotation();
--> statement-breakpoint

create function app.guard_quotation_line() returns trigger language plpgsql security definer set search_path = ''
as $$
declare parent public.quotations; row_org uuid; row_parent uuid;
begin
  if tg_op = 'DELETE' then row_org := old.org_id; row_parent := old.quotation_id;
  else row_org := new.org_id; row_parent := new.quotation_id; end if;
  if tg_op = 'UPDATE' and new.quotation_id <> old.quotation_id then perform app.fail('quotation_locked'); end if;
  select * into parent from public.quotations q where q.org_id = row_org and q.id = row_parent for no key update;
  if parent.id is not null and (parent.converted_invoice_id is not null or parent.status in ('accepted', 'rejected')) then
    perform app.fail('quotation_locked');
  end if;
  return case when tg_op = 'DELETE' then old else new end;
end $$;
--> statement-breakpoint
create trigger quotation_lines_guard before insert or update or delete on quotation_lines for each row execute function app.guard_quotation_line();
--> statement-breakpoint

revoke execute on all functions in schema app from public;
