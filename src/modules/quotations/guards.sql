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
