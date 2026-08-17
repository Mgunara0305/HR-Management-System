/**
 * What Supabase provisions before any project migration runs.
 *
 * Shared by the migration rehearsal and the backup restore drill, which both
 * build an empty database and replay migrations into it. It lived in the
 * rehearsal script; the drill copied it and the copy immediately drifted —
 * the storage tables were dropped in transcription and migration 12 failed on
 * `storage.buckets` not existing.
 *
 * Kept minimal and deliberately faithful: only the objects the migrations
 * actually reference. Adding more would make the rehearsal easier than the
 * real thing, which is the one thing a rehearsal must never be.
 */
export const PLATFORM_BASELINE = `
create schema if not exists auth;
create schema if not exists storage;
create schema if not exists extensions;

create extension if not exists pgcrypto with schema extensions;
create extension if not exists citext with schema extensions;
create extension if not exists pg_trgm with schema extensions;

-- Roles are cluster-wide on a real instance; created here only if absent so
-- the rehearsal works on a plain PostgreSQL server too.
do $bootstrap$
begin
  if not exists (select 1 from pg_roles where rolname = 'anon') then
    create role anon nologin noinherit;
  end if;
  if not exists (select 1 from pg_roles where rolname = 'authenticated') then
    create role authenticated nologin noinherit;
  end if;
  if not exists (select 1 from pg_roles where rolname = 'service_role') then
    create role service_role nologin noinherit bypassrls;
  end if;
end
$bootstrap$;

create table if not exists auth.users (
  id uuid primary key default gen_random_uuid(),
  email text,
  encrypted_password text,
  raw_user_meta_data jsonb,
  created_at timestamptz not null default now()
);

create or replace function auth.uid() returns uuid
language sql stable as $fn$
  select nullif(
    current_setting('request.jwt.claims', true)::jsonb ->> 'sub', '')::uuid;
$fn$;

create or replace function auth.role() returns text
language sql stable as $fn$
  select nullif(
    current_setting('request.jwt.claims', true)::jsonb ->> 'role', '');
$fn$;

create or replace function auth.jwt() returns jsonb
language sql stable as $fn$
  select coalesce(
    nullif(current_setting('request.jwt.claims', true), '')::jsonb, '{}'::jsonb);
$fn$;

create table if not exists storage.buckets (
  id text primary key,
  name text not null,
  public boolean not null default false,
  file_size_limit bigint,
  allowed_mime_types text[],
  created_at timestamptz not null default now()
);

create table if not exists storage.objects (
  id uuid primary key default gen_random_uuid(),
  bucket_id text references storage.buckets (id),
  name text,
  owner uuid,
  created_at timestamptz not null default now(),
  metadata jsonb
);

grant usage on schema public, auth, storage, extensions
  to anon, authenticated, service_role;
`;
