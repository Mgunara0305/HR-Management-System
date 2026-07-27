-- pgTAP: history immutability, change-request application, cycle prevention,
-- and document sensitivity boundaries.
begin;
create extension if not exists pgtap with schema extensions;

select plan(14);

-- ---------------------------------------------------------------------------
-- History is append-only and not directly writable through the API roles
-- ---------------------------------------------------------------------------
select throws_ok(
  $$update public.employee_history set reason = 'tampered'
    where employee_id = '33333333-3333-3333-3333-000000000004'$$,
  'P0001', 'This table is append-only',
  'History rows cannot be updated'
);

set local role authenticated;
set local request.jwt.claims to
  '{"sub":"11111111-1111-1111-1111-111111111103","role":"authenticated"}';

select throws_ok(
  $$insert into public.employee_history
      (employee_id, company_id, change_type, effective_date)
    values ('33333333-3333-3333-3333-000000000004',
            '22222222-2222-2222-2222-222222222211', 'other', current_date)$$,
  '42501', null,
  'Even HR cannot insert history directly (definer functions only)'
);

-- ---------------------------------------------------------------------------
-- Change request lifecycle (as company HR with approve permission)
-- ---------------------------------------------------------------------------
select lives_ok(
  $$insert into public.employee_change_requests
      (id, employee_id, company_id, request_type, current_values,
       requested_values, reason, effective_date, requested_by)
    values ('55555555-5555-5555-5555-000000000001',
            '33333333-3333-3333-3333-000000000004',
            '22222222-2222-2222-2222-222222222211',
            'contact_change',
            '{"phone": "+263 77 000 0004"}',
            '{"phone": "+263 77 999 8877"}',
            'pgTAP test', current_date,
            '11111111-1111-1111-1111-111111111103')$$,
  'HR can raise a change request'
);

select lives_ok(
  $$select public.apply_change_request('55555555-5555-5555-5555-000000000001')$$,
  'Approver can apply the request'
);

select is(
  (select phone from public.employees
   where id = '33333333-3333-3333-3333-000000000004'),
  '+263 77 999 8877',
  'Applied change updated the employee'
);

select is(
  (select count(*)::int from public.employee_history
   where employee_id = '33333333-3333-3333-3333-000000000004'
     and change_type = 'contact_change'
     and previous_values->>'phone' = '+263 77 000 0004'),
  1, 'History preserved the previous value'
);

select is(
  (select status from public.employee_change_requests
   where id = '55555555-5555-5555-5555-000000000001'),
  'applied', 'Request marked applied'
);

-- Idempotent retry: same history id, no duplicate history rows
select is(
  (select public.apply_change_request('55555555-5555-5555-5555-000000000001')),
  (select history_id from public.employee_change_requests
   where id = '55555555-5555-5555-5555-000000000001'),
  'Re-applying returns the same history id (idempotent)'
);

select is(
  (select count(*)::int from public.employee_history
   where employee_id = '33333333-3333-3333-3333-000000000004'
     and change_type = 'contact_change'),
  1, 'No duplicate history on retry'
);

-- ---------------------------------------------------------------------------
-- Circular reporting prevention
-- ---------------------------------------------------------------------------
select throws_ok(
  $$update public.employee_assignments
      set manager_employee_id = '33333333-3333-3333-3333-000000000004'
    where employee_id = '33333333-3333-3333-3333-000000000003'
      and effective_to is null$$,
  '23514', 'Circular reporting relationship detected',
  'Cycle in reporting chain is rejected'
);

-- ---------------------------------------------------------------------------
-- Documents: self-upload rules and sensitivity boundaries
-- ---------------------------------------------------------------------------
set local request.jwt.claims to
  '{"sub":"11111111-1111-1111-1111-111111111106","role":"authenticated"}';

select lives_ok(
  $$insert into public.documents (id, company_id, employee_id, category_id, title)
    values ('55555555-5555-5555-5555-000000000002',
            '22222222-2222-2222-2222-222222222211',
            '33333333-3333-3333-3333-000000000004',
            (select id from public.document_categories where key = 'cv'),
            'My CV')$$,
  'Employee can create a document in a self-uploadable category'
);

select throws_ok(
  $$insert into public.documents (company_id, employee_id, category_id, title)
    values ('22222222-2222-2222-2222-222222222211',
            '33333333-3333-3333-3333-000000000004',
            (select id from public.document_categories where key = 'exit_document'),
            'Nope')$$,
  '42501', null,
  'Employee cannot create documents in restricted categories'
);

-- Manager (Farai) sees the report's STANDARD document metadata...
set local request.jwt.claims to
  '{"sub":"11111111-1111-1111-1111-111111111105","role":"authenticated"}';

select is(
  (select count(*)::int from public.documents
   where id = '55555555-5555-5555-5555-000000000002'),
  1, 'Manager sees standard-category document of a report'
);

-- ...but a medical document (inserted server-side) stays invisible to them.
reset role;
insert into public.documents (id, company_id, employee_id, category_id, title)
values ('55555555-5555-5555-5555-000000000003',
        '22222222-2222-2222-2222-222222222211',
        '33333333-3333-3333-3333-000000000004',
        (select id from public.document_categories where key = 'medical_certificate'),
        'Sick note');

set local role authenticated;
set local request.jwt.claims to
  '{"sub":"11111111-1111-1111-1111-111111111105","role":"authenticated"}';

select is(
  (select count(*)::int from public.documents
   where id = '55555555-5555-5555-5555-000000000003'),
  0, 'Manager cannot see medical documents'
);

select * from finish();
rollback;
