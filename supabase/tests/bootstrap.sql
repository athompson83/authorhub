-- Only for a disposable vanilla PostgreSQL test container (not hosted Supabase).
do $$begin if not exists(select 1 from pg_roles where rolname='anon') then create role anon nologin;end if;end$$;
do $$begin if not exists(select 1 from pg_roles where rolname='authenticated') then create role authenticated nologin;end if;end$$;
do $$begin if not exists(select 1 from pg_roles where rolname='service_role') then create role service_role nologin bypassrls;end if;end$$;
create schema auth;
create table auth.users(id uuid primary key,email text,raw_user_meta_data jsonb default '{}',last_sign_in_at timestamptz default now());
create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$;
grant usage on schema auth, public to authenticated,anon;
grant execute on function auth.uid() to authenticated,anon;
-- Explicit hosted defaults are broader than SQL grants to PUBLIC. Tests must
-- cover an older project where Supabase pre-grants both tables and functions.
alter default privileges in schema public grant all on tables to anon,authenticated,service_role;
alter default privileges in schema public grant execute on functions to anon,authenticated,service_role;
-- Minimal Storage catalog for policy/lease tests on vanilla PostgreSQL.
create schema storage;
create table storage.buckets(id text primary key,name text,public boolean,file_size_limit bigint,allowed_mime_types text[]);
create table storage.objects(id uuid primary key default gen_random_uuid(),bucket_id text references storage.buckets(id),name text not null unique);
alter table storage.objects enable row level security;
grant usage on schema storage to authenticated;
grant select,insert,update,delete on storage.objects to authenticated;
-- Simulate an existing application's independently authorized database API.
-- These rows and functions must never be installed outside the local fixture.
create table public.legacy_shared_backend_probe (marker text primary key);
insert into public.legacy_shared_backend_probe values ('existing-data');
alter table public.legacy_shared_backend_probe enable row level security;
revoke all on public.legacy_shared_backend_probe from public,anon,authenticated;
grant select on public.legacy_shared_backend_probe to service_role;
create function public.legacy_shared_backend_probe_read() returns text
language sql set search_path = '' as $$
  select marker from public.legacy_shared_backend_probe limit 1;
$$;
revoke all on function public.legacy_shared_backend_probe_read() from public,anon,authenticated;
grant execute on function public.legacy_shared_backend_probe_read() to service_role;
