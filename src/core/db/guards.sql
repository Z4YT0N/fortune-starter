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
