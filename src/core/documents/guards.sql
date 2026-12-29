-- Shared arithmetic for priced documents. The same rules as src/lib/money/calculate.ts, restated in SQL
-- so that a document with wrong figures cannot be issued whatever code produced it.

create function app.currency_exponent(currency text) returns integer language sql immutable set search_path = ''
as $$ select case when currency in ('KWD', 'BHD', 'OMR', 'JOD', 'TND', 'IQD', 'LYD') then 3
                  when currency in ('JPY', 'KRW') then 0 else 2 end $$;
--> statement-breakpoint
grant execute on function app.currency_exponent(text) to app_user;
--> statement-breakpoint

-- What issued credit notes left of an invoice, for each VAT group. Obeys the row-level security of whoever asks.
create function app.left_to_credit(invoice uuid)
returns table (category text, rate numeric, reason_code text, taxable bigint, tax bigint, taxable_base bigint, tax_base bigint)
language sql stable set search_path = ''
as $$
  select o.category, o.rate, o.reason_code,
    (o.taxable - coalesce(sum(x.taxable), 0))::bigint, (o.tax - coalesce(sum(x.tax), 0))::bigint,
    (o.taxable_base - coalesce(sum(x.taxable_base), 0))::bigint, (o.tax_base - coalesce(sum(x.tax_base), 0))::bigint
  from public.invoice_taxes o
  left join (public.invoice_taxes x join public.invoices n on n.id = x.invoice_id and n.status = 'issued' and n.original_invoice_id = invoice)
    on x.category = o.category and x.rate = o.rate and x.reason_code = o.reason_code
  where o.invoice_id = invoice
  group by o.category, o.rate, o.reason_code, o.taxable, o.tax, o.taxable_base, o.tax_base
$$;
--> statement-breakpoint
grant execute on function app.left_to_credit(uuid) to app_user;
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
  then perform app.fail('totals_mismatch'); end if;

  -- Every group of lines has one tax row with its share of the discount, and its VAT is the rounded product of
  -- taxable amount and rate. On a credit note it is what is left of the invoice's VAT, less the VAT of what is left
  -- afterwards: rule 5 in calculate.ts.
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
  left join app.left_to_credit(inv.original_invoice_id) r on r.category = t.category and r.rate = t.rate and r.reason_code = t.reason_code
  where g.net is null or t.taxable is null
    or t.taxable <> g.net - g.discount
    or t.tax <> coalesce(r.tax - round((r.taxable - t.taxable) * t.rate / 100), round(t.taxable * t.rate / 100))
    or t.taxable_base <> coalesce(r.taxable_base - round((r.taxable - t.taxable) * to_base), round(t.taxable * to_base))
    or t.tax_base <> coalesce(r.tax_base - round((r.tax - t.tax) * to_base), round(t.tax * to_base));
  -- Another credit note was issued after this one was saved.
  if bad > 0 and inv.kind = 'credit_note' then perform app.fail('credit_outdated'); end if;
  if bad > 0 or (select sum(t.taxable) <> inv.taxable_total or sum(t.tax) <> inv.tax_total or sum(t.tax_base) <> inv.tax_total_base
                 or sum(t.taxable_base) <> inv.total_base - inv.tax_total_base
                 from public.invoice_taxes t where t.invoice_id = inv.id)
  then perform app.fail('totals_mismatch'); end if;
end $$;
