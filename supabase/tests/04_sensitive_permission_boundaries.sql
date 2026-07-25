-- pgTAP: sensitive-permission boundaries (verification steps 16–20).
-- Confirms unauthorised roles hold no payroll/discipline/grievance/medical
-- permissions, IT admin gets no confidential HR access, employees cannot
-- read other employees' records, and anon cannot execute RPC functions.
begin;
create extension if not exists pgtap with schema extensions;

select plan(17);

-- ---------------------------------------------------------------------------
-- Step 16: employee cannot read another employee's private information
-- ---------------------------------------------------------------------------
set local role authenticated;
set local request.jwt.claims to
  '{"sub":"11111111-1111-1111-1111-111111111106","role":"authenticated"}';

select is(
  (select count(*)::int from public.profiles
   where id <> '11111111-1111-1111-1111-111111111106'),
  0,
  'Employee sees no other profiles'
);

select is(
  (select count(*)::int from public.login_history
   where user_id is distinct from '11111111-1111-1111-1111-111111111106'),
  0,
  'Employee sees no other login history'
);

-- ---------------------------------------------------------------------------
-- Step 18: payroll / disciplinary / grievance / medical / confidential
-- permissions unavailable to unauthorised roles
-- ---------------------------------------------------------------------------
select ok(not app.has_permission('payroll.read'),
  'Employee lacks payroll.read');
select ok(not app.has_permission('discipline.read'),
  'Employee lacks discipline.read');
select ok(not app.has_permission('grievances.read'),
  'Employee lacks grievances.read');
select ok(not app.has_permission('employees.read_medical'),
  'Employee lacks employees.read_medical');
select ok(not app.has_permission('employees.read_bank'),
  'Employee lacks employees.read_bank');
select ok(not app.has_permission('documents.read_confidential'),
  'Employee lacks documents.read_confidential');

-- Line manager: operational permissions but no payroll/case confidentiality.
set local request.jwt.claims to
  '{"sub":"11111111-1111-1111-1111-111111111105","role":"authenticated"}';

select ok(not app.has_permission('payroll.read'),
  'Line manager lacks payroll.read');
select ok(not app.has_permission('grievances.read'),
  'Line manager lacks grievances.read');
select ok(not app.has_permission('employees.read_compensation'),
  'Line manager lacks employees.read_compensation');

-- ---------------------------------------------------------------------------
-- Step 19: IT administrator manages access without confidential HR data
-- ---------------------------------------------------------------------------
set local request.jwt.claims to
  '{"sub":"11111111-1111-1111-1111-111111111107","role":"authenticated"}';

select ok(app.has_permission('users.manage'),
  'IT admin can administer users');
select ok(not app.has_permission('payroll.read'),
  'IT admin lacks payroll.read');
select ok(not app.has_permission('employees.read_compensation'),
  'IT admin lacks employees.read_compensation');
select ok(not app.has_permission('discipline.read')
      and not app.has_permission('grievances.read')
      and not app.has_permission('employees.read_medical'),
  'IT admin lacks case and medical permissions');

-- ---------------------------------------------------------------------------
-- Step 20: no session / anon cannot use the RPC surface or tables
-- ---------------------------------------------------------------------------
reset role;
set local role anon;
set local request.jwt.claims to '{"role":"anon"}';

select throws_ok(
  $$select public.get_effective_setting('general','date_format')$$,
  '42501',
  'permission denied for function get_effective_setting',
  'anon cannot execute get_effective_setting'
);

select throws_ok(
  $$select count(*) from public.companies$$,
  '42501',
  'permission denied for table companies',
  'anon cannot read companies'
);

select * from finish();
rollback;
