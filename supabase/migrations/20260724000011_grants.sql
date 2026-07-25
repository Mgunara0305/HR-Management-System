-- =============================================================================
-- Phase 1 / Migration 11: explicit table privileges
-- =============================================================================
-- Live verification showed this project grants no table privileges to the
-- API roles by default. RLS is the row filter, but roles still need
-- table-level privileges to reach the tables at all. Grants are explicit so
-- the schema never depends on platform default-privilege behaviour.
--
-- anon receives NO table privileges: every policy is `to authenticated`,
-- and unauthenticated clients have no business reading HR tables.
-- TRUNCATE / REFERENCES / TRIGGER are never granted to authenticated
-- (TRUNCATE bypasses RLS).

grant usage on schema public to anon, authenticated, service_role;

grant select, insert, update, delete on all tables in schema public
  to authenticated;

grant all on all tables in schema public to service_role;

grant usage, select on all sequences in schema public
  to authenticated, service_role;

-- Future tables created by migrations (role postgres) get the same grants
-- automatically, so later phases cannot reintroduce this failure mode.
alter default privileges for role postgres in schema public
  grant select, insert, update, delete on tables to authenticated;

alter default privileges for role postgres in schema public
  grant all on tables to service_role;

alter default privileges for role postgres in schema public
  grant usage, select on sequences to authenticated, service_role;
