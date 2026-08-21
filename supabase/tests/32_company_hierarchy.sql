-- pgTAP: the group tree and what a company scope reaches (migration 112).
--
-- Two things are being asserted, and the second matters more than the first.
--
-- Widening: a scope on a parent reaches its descendants, which is the whole
-- reason the migration exists.
--
-- **Isolation: it reaches nothing else.** A tree that grants the subtree is
-- only correct if it still refuses the siblings. Every widening of an access
-- rule needs the refusal tested beside it, or the test suite only proves the
-- half that was intended.
begin;
create extension if not exists pgtap with schema extensions;

select plan(18);

-- ------------------------------------------------------------- structure ----
select ok(
  exists (select 1 from information_schema.columns
          where table_schema = 'public' and table_name = 'companies'
            and column_name = 'parent_company_id'),
  'companies.parent_company_id exists'
);

select ok(
  exists (select 1 from pg_class where relname = 'company_closure' and relrowsecurity),
  'company_closure has row level security enabled'
);

select ok(
  exists (select 1 from pg_class where relname = 'company_closure' and relforcerowsecurity),
  'and it is forced'
);

-- A fixture tree, independent of whatever the real group happens to be, so
-- this suite does not fail the day somebody sells a subsidiary.
insert into public.organisations (id, name, country_code, timezone, base_currency_code)
values ('aaaaaaaa-0000-0000-0000-00000000000a', 'TAP Org', 'ZW', 'Africa/Harare', 'USD');

insert into public.companies (id, organisation_id, code, name, default_currency_code, timezone, parent_company_id)
values
  ('aaaaaaaa-0000-0000-0000-000000000001', 'aaaaaaaa-0000-0000-0000-00000000000a', 'TAPTOP',  'TAP Top',    'USD', 'Africa/Harare', null),
  ('aaaaaaaa-0000-0000-0000-000000000002', 'aaaaaaaa-0000-0000-0000-00000000000a', 'TAPMIDA', 'TAP Mid A',  'USD', 'Africa/Harare', 'aaaaaaaa-0000-0000-0000-000000000001'),
  ('aaaaaaaa-0000-0000-0000-000000000003', 'aaaaaaaa-0000-0000-0000-00000000000a', 'TAPMIDB', 'TAP Mid B',  'USD', 'Africa/Harare', 'aaaaaaaa-0000-0000-0000-000000000001'),
  ('aaaaaaaa-0000-0000-0000-000000000004', 'aaaaaaaa-0000-0000-0000-00000000000a', 'TAPLEAF', 'TAP Leaf',   'USD', 'Africa/Harare', 'aaaaaaaa-0000-0000-0000-000000000002'),
  ('aaaaaaaa-0000-0000-0000-000000000005', 'aaaaaaaa-0000-0000-0000-00000000000a', 'TAPDEEP', 'TAP Deep',   'USD', 'Africa/Harare', 'aaaaaaaa-0000-0000-0000-000000000004');

-- --------------------------------------------------------------- closure ----
select is(
  (select count(*)::int from public.company_closure
    where ancestor_id = 'aaaaaaaa-0000-0000-0000-000000000001'),
  5,
  'the root covers itself and all four below it'
);

select is(
  (select depth from public.company_closure
    where ancestor_id = 'aaaaaaaa-0000-0000-0000-000000000001'
      and descendant_id = 'aaaaaaaa-0000-0000-0000-000000000005'),
  3,
  'depth counts the generations to the deepest leaf'
);

select is(
  (select count(*)::int from public.company_closure
    where ancestor_id = 'aaaaaaaa-0000-0000-0000-000000000003'),
  1,
  'a childless branch covers only itself'
);

select ok(
  not exists (
    select 1 from public.company_closure
    where ancestor_id = 'aaaaaaaa-0000-0000-0000-000000000002'
      and descendant_id = 'aaaaaaaa-0000-0000-0000-000000000003'),
  'one branch does not cover its sibling'
);

-- Re-parenting must rebuild, not append.
update public.companies
   set parent_company_id = 'aaaaaaaa-0000-0000-0000-000000000003'
 where id = 'aaaaaaaa-0000-0000-0000-000000000004';

select ok(
  exists (select 1 from public.company_closure
          where ancestor_id = 'aaaaaaaa-0000-0000-0000-000000000003'
            and descendant_id = 'aaaaaaaa-0000-0000-0000-000000000005'),
  'moving a branch carries its children to the new parent'
);

select ok(
  not exists (select 1 from public.company_closure
              where ancestor_id = 'aaaaaaaa-0000-0000-0000-000000000002'
                and descendant_id = 'aaaaaaaa-0000-0000-0000-000000000005'),
  'and detaches them from the old one'
);

update public.companies
   set parent_company_id = 'aaaaaaaa-0000-0000-0000-000000000002'
 where id = 'aaaaaaaa-0000-0000-0000-000000000004';

-- ------------------------------------------------------------- the guard ----
select throws_ok(
  $$update public.companies set parent_company_id = id
     where id = 'aaaaaaaa-0000-0000-0000-000000000001'$$,
  null,
  null,
  'a company cannot be its own parent'
);

select throws_ok(
  $$update public.companies
       set parent_company_id = 'aaaaaaaa-0000-0000-0000-000000000005'
     where id = 'aaaaaaaa-0000-0000-0000-000000000001'$$,
  null,
  null,
  'a company cannot be parented to its own descendant'
);

-- ----------------------------------------------------------------- scope ----
-- `app.in_company_scope` reads `auth.uid()`, so the check runs as a real user
-- with a real scope row rather than as the owner.
--
-- The subject is chosen by **lowest id**, not by `created_at`: the seeded
-- profiles share a timestamp, so `order by created_at limit 1` returned a
-- different person on different runs. One of those people holds
-- `organisation.group_access`, which makes `in_company_scope` true for every
-- company by design — so the two isolation assertions below failed roughly at
-- random and looked like a hierarchy bug rather than a fixture bug.
--
-- Their existing roles and scopes are cleared inside this transaction as well,
-- so the only access the subject has is the one this test grants. Without
-- that, the isolation assertions are only as trustworthy as whoever happens to
-- sort first.
create temporary table tap_subject on commit drop as
select id from public.profiles order by id limit 1;

delete from public.user_roles where user_id in (select id from tap_subject);
delete from public.user_company_scopes where user_id in (select id from tap_subject);

insert into public.user_company_scopes (user_id, company_id)
select id, 'aaaaaaaa-0000-0000-0000-000000000002' from tap_subject;

select lives_ok(
  $$select set_config('request.jwt.claims',
      json_build_object('sub', (select id::text from tap_subject),
                        'role', 'authenticated')::text, true)$$,
  'a caller identity can be set for the scope checks'
);

select ok(
  not app.has_permission('organisation.group_access'),
  'the subject does not hold group access, so the tree is what is being tested'
);

select ok(
  app.in_company_scope('aaaaaaaa-0000-0000-0000-000000000002'),
  'a scope reaches the company it names'
);

select ok(
  app.in_company_scope('aaaaaaaa-0000-0000-0000-000000000004'),
  'and reaches a child of it'
);

select ok(
  app.in_company_scope('aaaaaaaa-0000-0000-0000-000000000005'),
  'and a grandchild'
);

select ok(
  not app.in_company_scope('aaaaaaaa-0000-0000-0000-000000000003'),
  'but NOT a sibling branch'
);

select ok(
  not app.in_company_scope('aaaaaaaa-0000-0000-0000-000000000001'),
  'and NOT the parent above it — the tree grants downwards only'
);

select * from finish();
rollback;
