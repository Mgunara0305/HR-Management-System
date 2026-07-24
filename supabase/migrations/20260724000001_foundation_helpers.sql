-- =============================================================================
-- Phase 1 / Migration 1: extensions, app schema, and generic helpers
-- =============================================================================

create extension if not exists "pgcrypto";
create extension if not exists "citext";

-- Internal helper schema. Functions here are used by RLS policies and
-- server-side logic. Not exposed through PostgREST.
create schema if not exists app;

revoke all on schema app from public;
grant usage on schema app to authenticated, service_role;

-- Generic updated_at maintenance trigger.
create or replace function app.set_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

-- Blocks UPDATE/DELETE on append-only tables even for table owners running
-- through normal application paths.
create or replace function app.forbid_change()
returns trigger
language plpgsql
as $$
begin
  raise exception 'This table is append-only';
end;
$$;
