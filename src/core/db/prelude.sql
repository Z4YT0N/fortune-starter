-- Runs before any table exists. Everything the row-level security policies call lives here.
-- plpgsql is used on purpose: it does not check that the tables exist until the function first runs.

create extension if not exists pg_trgm;
--> statement-breakpoint
create schema if not exists app;
--> statement-breakpoint

-- `app_user` is a group role. The login role in DATABASE_URL is a member of it (see scripts/migrate.ts).
do $$ begin
  if not exists (select 1 from pg_roles where rolname = 'app_user') then
    create role app_user nologin noinherit;
  end if;
end $$;
--> statement-breakpoint
grant usage on schema public, app to app_user;
--> statement-breakpoint
-- Tables added by later migrations are reachable by the app automatically. Row-level security still
-- decides which rows; tests/integration/rls-coverage.test.ts fails when a table has none.
alter default privileges in schema public grant select, insert, update, delete on tables to app_user;
--> statement-breakpoint
alter default privileges in schema public grant usage, select on sequences to app_user;
--> statement-breakpoint

-- Request context. Set with set_config(..., is_local => true) at the start of every transaction, so a
-- pooled connection never carries one request's identity into the next.
create function app.user_id() returns uuid language sql stable set search_path = ''
  as $$ select nullif(current_setting('app.user_id', true), '')::uuid $$;
--> statement-breakpoint
create function app.org_id() returns uuid language sql stable set search_path = ''
  as $$ select nullif(current_setting('app.org_id', true), '')::uuid $$;
--> statement-breakpoint
create function app.is_system() returns boolean language sql stable set search_path = ''
  as $$ select coalesce(current_setting('app.system', true), '') = 'on' $$;
--> statement-breakpoint

-- Does the current user hold a permission in the current organisation?
create function app.can(wanted text) returns boolean language plpgsql stable security definer set search_path = ''
as $$
begin
  if app.is_system() then return true; end if;
  return exists (
    select 1
    from public.members m
    join public.roles r on r.org_id = m.org_id and r.id = m.role_id
    where m.org_id = app.org_id()
      and m.user_id = app.user_id()
      and m.status = 'active'
      and (r.is_owner or exists (
        select 1 from public.role_permissions p where p.role_id = r.id and p.permission = wanted
      ))
  );
end $$;
--> statement-breakpoint

-- Is the current user an active member of the current organisation?
create function app.is_member() returns boolean language plpgsql stable security definer set search_path = ''
as $$
begin
  if app.is_system() then return true; end if;
  return exists (
    select 1 from public.members m
    where m.org_id = app.org_id() and m.user_id = app.user_id() and m.status = 'active'
  );
end $$;
--> statement-breakpoint

-- The organisations the current user belongs to. Needed before one of them has been chosen.
create function app.my_org_ids() returns setof uuid language plpgsql stable security definer set search_path = ''
as $$
begin
  return query select m.org_id from public.members m where m.user_id = app.user_id() and m.status = 'active';
end $$;
--> statement-breakpoint

-- Active members of the current organisation who hold a permission: the audience of a notification.
create function app.members_with(wanted text) returns setof uuid language plpgsql stable security definer set search_path = ''
as $$
begin
  if not app.is_member() then return; end if;
  return query
    select m.user_id from public.members m join public.roles r on r.id = m.role_id
    where m.org_id = app.org_id() and m.status = 'active'
      and (r.is_owner or exists (select 1 from public.role_permissions p where p.role_id = r.id and p.permission = wanted));
end $$;
--> statement-breakpoint

-- True when every permission of `role` is also held by the current user. People can only hand out,
-- change or act on roles that are not stronger than their own.
create function app.covers_role(role uuid) returns boolean language plpgsql stable security definer set search_path = ''
as $$
declare target record;
begin
  if app.is_system() then return true; end if;
  select * into target from public.roles r where r.id = role and r.org_id = app.org_id();
  if not found then return false; end if;
  if target.is_owner then
    return exists (
      select 1 from public.members m join public.roles r on r.id = m.role_id
      where m.org_id = app.org_id() and m.user_id = app.user_id() and m.status = 'active' and r.is_owner
    );
  end if;
  return not exists (
    select 1 from public.role_permissions p where p.role_id = role and not app.can(p.permission)
  );
end $$;
--> statement-breakpoint

-- Folds Arabic spelling variants, diacritics, letter case and Arabic-Indic digits, so that a search for
-- "احمد" finds "أحمد". Immutable: generated columns depend on it.
create function app.normalize_text(value text) returns text language sql immutable parallel safe set search_path = ''
as $$
  select lower(translate(
    regexp_replace(coalesce(value, ''), '[' || chr(1611) || '-' || chr(1618) || chr(1600) || chr(1648) || chr(8206) || chr(8207) || chr(8234) || '-' || chr(8238) || chr(8294) || '-' || chr(8297) || ']', '', 'g'),
    'أإآٱىةؤئ٠١٢٣٤٥٦٧٨٩۰۱۲۳۴۵۶۷۸۹',
    'اااايهوي01234567890123456789'
  ))
$$;
--> statement-breakpoint

create function app.touch_updated_at() returns trigger language plpgsql set search_path = ''
as $$ begin new.updated_at := now(); return new; end $$;
--> statement-breakpoint

-- Raises an error the application knows how to translate: the message is an error code.
create function app.fail(code text) returns void language plpgsql set search_path = ''
as $$ begin raise exception using errcode = 'P0001', message = code; end $$;
--> statement-breakpoint
grant execute on function app.user_id(), app.org_id(), app.is_system(), app.can(text), app.is_member(),
  app.my_org_ids(), app.members_with(text), app.covers_role(uuid), app.normalize_text(text), app.touch_updated_at(), app.fail(text) to app_user;
