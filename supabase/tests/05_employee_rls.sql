-- pgTAP: Phase 2 employee visibility matrix (hosted dev DB, seeded data).
-- Personas: Nyasha (employee, ...0004), Farai (line manager, ...0003),
-- Rudo (company HR Acacia), Kudzai (IT admin), Tapiwa (group HR),
-- Blessing (payroll manager Acacia, also employee ...0007), anon.
begin;
create extension if not exists pgtap with schema extensions;

select plan(19);

-- ---------------------------------------------------------------------------
-- Employee self-service scope (Nyasha)
-- ---------------------------------------------------------------------------
set local role authenticated;
set local request.jwt.claims to
  '{"sub":"11111111-1111-1111-1111-111111111106","role":"authenticated"}';

select is(
  (select count(*)::int from public.employees
   where id = '33333333-3333-3333-3333-000000000004'),
  1, 'Employee sees own record'
);

select is(
  (select count(*)::int from public.employees
   where id <> '33333333-3333-3333-3333-000000000004'),
  0, 'Employee sees no other employee records'
);

select is(
  (select count(*)::int from public.employee_identity_details
   where employee_id = '33333333-3333-3333-3333-000000000004'),
  1, 'Employee sees own identity details'
);

select is(
  (select count(*)::int from public.employee_identity_details
   where employee_id <> '33333333-3333-3333-3333-000000000004'),
  0, 'Employee sees no other identity details'
);

-- Employee cannot silently edit their own snapshot (no update policy for
-- self): the update matches no policy rows, so the value stays unchanged.
update public.employees set phone = '+263 00 000 0000'
 where id = '33333333-3333-3333-3333-000000000004';

select is(
  (select phone from public.employees
   where id = '33333333-3333-3333-3333-000000000004'),
  '+263 77 000 0004',
  'Employee cannot directly update own employee record'
);

-- Employee cannot read HR notes at all
select is(
  (select count(*)::int from public.employee_notes),
  0, 'Employee sees no HR notes'
);

-- ---------------------------------------------------------------------------
-- Line manager scope (Farai): reporting hierarchy only
-- ---------------------------------------------------------------------------
set local request.jwt.claims to
  '{"sub":"11111111-1111-1111-1111-111111111105","role":"authenticated"}';

select is(
  (select count(*)::int from public.employees
   where id = '33333333-3333-3333-3333-000000000004'),
  1, 'Manager sees direct report'
);

select ok(
  (select count(*) from public.employees) > 1,
  'Manager sees their reports'
);

select is(
  (select count(*)::int from public.employees
   where id = '33333333-3333-3333-3333-000000000007'),
  0, 'Manager cannot see employees outside their chain (payroll officer)'
);

select is(
  (select count(*)::int from public.employee_identity_details
   where employee_id = '33333333-3333-3333-3333-000000000004'),
  0, 'Manager cannot see report identity numbers'
);

select is(
  (select count(*)::int from public.employees e
   where e.company_id = '22222222-2222-2222-2222-222222222212'),
  0, 'Manager sees nothing in sibling companies'
);

-- ---------------------------------------------------------------------------
-- Company HR scope (Rudo, Acacia only)
-- ---------------------------------------------------------------------------
set local request.jwt.claims to
  '{"sub":"11111111-1111-1111-1111-111111111103","role":"authenticated"}';

select ok(
  (select count(*) from public.employees
   where company_id = '22222222-2222-2222-2222-222222222211') >= 30,
  'Company HR sees all Acacia employees'
);

select is(
  (select count(*)::int from public.employees
   where company_id <> '22222222-2222-2222-2222-222222222211'),
  0, 'Company HR sees no other companies'' employees'
);

select is(
  (select count(*)::int from public.employee_identity_details i
   join public.employees e on e.id = i.employee_id
   where e.company_id = '22222222-2222-2222-2222-222222222211'
     and i.employee_id = '33333333-3333-3333-3333-000000000004'),
  1, 'Company HR (read_identity) sees identity details in company'
);

-- ---------------------------------------------------------------------------
-- Group HR (Tapiwa): all companies, including archived employees
-- ---------------------------------------------------------------------------
set local request.jwt.claims to
  '{"sub":"11111111-1111-1111-1111-111111111102","role":"authenticated"}';

select is(
  (select count(*)::int from public.employees),
  52, 'Group HR sees every employee in the group'
);

select is(
  (select count(*)::int from public.employees where record_status = 'archived'),
  1, 'Group HR sees archived employees'
);

-- ---------------------------------------------------------------------------
-- IT administrator (Kudzai): no employee data at all
-- ---------------------------------------------------------------------------
set local request.jwt.claims to
  '{"sub":"11111111-1111-1111-1111-111111111107","role":"authenticated"}';

select is(
  (select count(*)::int from public.employees),
  0, 'IT admin sees no employee records'
);

select is(
  (select count(*)::int from public.employee_identity_details),
  0, 'IT admin sees no identity details'
);

-- ---------------------------------------------------------------------------
-- Payroll manager (Blessing): company employees yes, confidential notes no
-- ---------------------------------------------------------------------------
set local request.jwt.claims to
  '{"sub":"11111111-1111-1111-1111-111111111104","role":"authenticated"}';

select ok(
  not app.has_permission('employees.read_notes_confidential')
  and not app.has_permission('employees.approve_changes'),
  'Payroll manager lacks confidential-notes and approval permissions'
);

select * from finish();
rollback;
