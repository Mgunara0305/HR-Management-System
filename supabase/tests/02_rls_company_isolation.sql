-- pgTAP: cross-company isolation and permission behaviour.
-- Uses seed users; run after `supabase db reset` (applies migrations + seed).
begin;
create extension if not exists pgtap with schema extensions;

select plan(10);

-- Simulate the Acacia-bound Company HR Manager (seed user hr.acacia@).
set local role authenticated;
set local request.jwt.claims to
  '{"sub":"11111111-1111-1111-1111-111111111103","role":"authenticated"}';

select is(
  (select count(*)::int from public.companies where code = 'ACACIA'),
  1,
  'Company HR sees own company'
);

select is(
  (select count(*)::int from public.companies where code = 'BAOBAB'),
  0,
  'Company HR cannot see sibling company'
);

select is(
  (select count(*)::int from public.departments
   where company_id = '22222222-2222-2222-2222-222222222212'),
  0,
  'Company HR cannot see sibling company departments'
);

select ok(
  app.has_permission('organisation.manage'),
  'Company HR holds organisation.manage'
);

select ok(
  app.has_permission_in_company('organisation.manage',
    '22222222-2222-2222-2222-222222222211'),
  'Company HR can manage own company'
);

select ok(
  not app.has_permission_in_company('organisation.manage',
    '22222222-2222-2222-2222-222222222212'),
  'Company HR cannot manage sibling company'
);

-- Simulate the plain employee (seed user employee@).
set local request.jwt.claims to
  '{"sub":"11111111-1111-1111-1111-111111111106","role":"authenticated"}';

select ok(
  not app.has_permission('users.manage'),
  'Employee has no user administration permission'
);

select is(
  (select count(*)::int from public.user_roles
   where user_id <> '11111111-1111-1111-1111-111111111106'),
  0,
  'Employee cannot read other user role assignments'
);

select is(
  (select count(*)::int from public.notifications
   where user_id <> '11111111-1111-1111-1111-111111111106'),
  0,
  'Employee cannot read other user notifications'
);

select is(
  (select count(*)::int from public.audit_logs),
  0,
  'Employee cannot read audit logs'
);

select * from finish();
rollback;
