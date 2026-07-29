-- pgTAP: Phase 7 offboarding and letters — clearance built from real records,
-- final pay gated on clearance, archive rather than delete, and letters
-- generated only from approved templates using declared fields. Rolls back.
begin;
create extension if not exists pgtap with schema extensions;

select plan(28);

set local role authenticated;
set local request.jwt.claims to
  '{"sub":"11111111-1111-1111-1111-111111111101","role":"authenticated"}';

-- ---------------------------------------------------------------------------
-- Offboarding
-- ---------------------------------------------------------------------------
insert into public.offboarding_cases
  (id, company_id, reference, employee_id, reason, last_working_day, termination_date)
select '23000007-0000-0000-0000-000000000001',
       '22222222-2222-2222-2222-222222222211', 'OFF-TEST-001', e.id,
       'resignation', current_date + 30, current_date + 30
from public.employees e
where e.company_id = '22222222-2222-2222-2222-222222222211'
  and e.employee_number = 'ACA-0004';

select ok(
  public.generate_clearance_list('23000007-0000-0000-0000-000000000001') > 0,
  'A clearance list is generated');

-- The employee holds a key set (seeded), so that must appear as an item taken
-- from the asset record rather than typed by hand.
select is(
  (select count(*)::int from public.clearance_items
   where offboarding_id = '23000007-0000-0000-0000-000000000001'
     and source = 'asset'),
  1, 'An asset still held becomes a clearance item from the asset record');

select ok(
  (select item like '%Avondale front key set%' from public.clearance_items
   where offboarding_id = '23000007-0000-0000-0000-000000000001'
     and source = 'asset'),
  'The clearance item names the actual asset');

select ok(
  (select count(*) from public.clearance_items
   where offboarding_id = '23000007-0000-0000-0000-000000000001'
     and source = 'leave') > 0,
  'The leave balance appears as an item from the leave record');

select ok(
  (select count(*) from public.clearance_items
   where offboarding_id = '23000007-0000-0000-0000-000000000001'
     and is_mandatory) >= 5,
  'The standard mandatory items are present');

-- Generating twice does not duplicate the list.
select ok(
  public.generate_clearance_list('23000007-0000-0000-0000-000000000001') > 0,
  'The list can be regenerated as things settle');

select is(
  (select count(*)::int from public.clearance_items
   where offboarding_id = '23000007-0000-0000-0000-000000000001'
     and source = 'asset'),
  1, 'Regenerating does not duplicate an item');

select throws_ok(
  $$update public.clearance_items set status = 'waived', waiver_reason = 'no'
    where offboarding_id = '23000007-0000-0000-0000-000000000001'
      and source = 'asset'$$,
  '22000', 'Waiving a clearance item requires a reason',
  'Waiving a clearance item requires a reason');

-- ---------------------------------------------------------------------------
-- Final settlement
-- ---------------------------------------------------------------------------
insert into public.final_settlements (
  id, company_id, offboarding_id, employee_id, outstanding_salary,
  leave_payment, notice_payment, loan_recovery, currency_code, status
) values (
  '24000007-0000-0000-0000-000000000001',
  '22222222-2222-2222-2222-222222222211',
  '23000007-0000-0000-0000-000000000001',
  (select id from public.employees
    where company_id = '22222222-2222-2222-2222-222222222211'
      and employee_number = 'ACA-0004'),
  1200, 340, 800, 250, 'USD', 'calculated'
);

select is(
  (select gross_payable from public.final_settlements
   where id = '24000007-0000-0000-0000-000000000001'),
  2340.00::numeric, 'Gross is the sum of the payment components');

select is(
  (select total_deductions from public.final_settlements
   where id = '24000007-0000-0000-0000-000000000001'),
  250.00::numeric, 'Deductions are the sum of the recovery components');

select is(
  (select net_payable from public.final_settlements
   where id = '24000007-0000-0000-0000-000000000001'),
  2090.00::numeric, 'Net is gross less deductions, derived not typed');

select throws_ok(
  $$select public.approve_final_settlement(
      '24000007-0000-0000-0000-000000000001')$$,
  '22000', null,
  'Final pay cannot be approved while a mandatory clearance item is open');

select throws_ok(
  $$select public.complete_offboarding('23000007-0000-0000-0000-000000000001')$$,
  '22000', null, 'A case cannot be closed with clearance outstanding');

update public.clearance_items set status = 'cleared'
 where offboarding_id = '23000007-0000-0000-0000-000000000001' and is_mandatory;

select is(
  public.approve_final_settlement('24000007-0000-0000-0000-000000000001',
    'Checked against the clearance list.'),
  'approved', 'Final pay is approved once clearance is complete');

select throws_ok(
  $$update public.final_settlements set outstanding_salary = 5000
    where id = '24000007-0000-0000-0000-000000000001'$$,
  '42501', null, 'An approved settlement''s figures cannot be changed');

select is(
  public.complete_offboarding('23000007-0000-0000-0000-000000000001',
    'All clearance settled and final pay approved.'),
  'completed', 'The case completes');

-- Archived, not deleted: the history has to survive the person leaving.
select is(
  (select record_status from public.employees
   where company_id = '22222222-2222-2222-2222-222222222211'
     and employee_number = 'ACA-0004'),
  'archived', 'Completing an offboarding archives the employee record');

select is(
  (select employment_status from public.employees
   where company_id = '22222222-2222-2222-2222-222222222211'
     and employee_number = 'ACA-0004'),
  'terminated', 'The employment status follows the reason for leaving');

select ok(
  (select count(*) from public.employees
   where company_id = '22222222-2222-2222-2222-222222222211'
     and employee_number = 'ACA-0004') = 1,
  'The employee record still exists');

-- ---------------------------------------------------------------------------
-- Letters
-- ---------------------------------------------------------------------------
select throws_ok(
  $$update public.letter_template_versions set body = 'quietly changed'
    where id = '1f000007-0000-0000-0000-000000000001'$$,
  '42501', null, 'An approved template version cannot be edited');

select isnt(
  public.generate_letter(
    '1f000007-0000-0000-0000-000000000001',
    (select id from public.employees
      where company_id = '22222222-2222-2222-2222-222222222211'
        and employee_number = 'ACA-0002'),
    'Bank loan application', 'The Manager, Example Bank'),
  null, 'A letter is generated from an approved template version');

select ok(
  (select rendered_body not like '%{{employee_name}}%'
   from public.generated_letters
   where template_version_id = '1f000007-0000-0000-0000-000000000001'
   order by created_at desc limit 1),
  'Declared merge fields are substituted');

select ok(
  (select rendered_body like '%Rudo%'
   from public.generated_letters
   where template_version_id = '1f000007-0000-0000-0000-000000000001'
   order by created_at desc limit 1),
  'The letter names the employee it is about');

-- A draft version cannot be used.
insert into public.letter_template_versions
  (id, template_id, version_number, body, status)
values ('25000007-0000-0000-0000-000000000001',
        '1e000007-0000-0000-0000-000000000001', 9,
        'A draft that should not be usable.', 'draft');

select throws_ok(
  $$select public.generate_letter(
      '25000007-0000-0000-0000-000000000001',
      (select id from public.employees
        where company_id = '22222222-2222-2222-2222-222222222211'
          and employee_number = 'ACA-0002'))$$,
  '22000', 'Only an approved template version can be used to generate a letter.',
  'A draft template version cannot generate a letter');

-- An issued letter is a statement already made.
do $$
declare v_id uuid;
begin
  select id into v_id from public.generated_letters
   where template_version_id = '1f000007-0000-0000-0000-000000000001'
   order by created_at desc limit 1;
  perform public.issue_letter(v_id);
end $$;

select is(
  (select status from public.generated_letters
   where template_version_id = '1f000007-0000-0000-0000-000000000001'
   order by created_at desc limit 1),
  'issued', 'An approved letter can be issued');

select throws_ok(
  $$update public.generated_letters set rendered_body = 'rewritten'
    where template_version_id = '1f000007-0000-0000-0000-000000000001'$$,
  '42501', null, 'An issued letter cannot be rewritten');

-- A salary letter needs the compensation permission. Rudo can see the
-- employee and holds letters.generate, so removing just the compensation
-- permission isolates the gate being tested.
reset role;
set local role postgres;
delete from public.role_permissions rp
using public.roles r, public.permissions p
where rp.role_id = r.id and rp.permission_id = p.id
  and r.key = 'company_hr_manager' and p.key = 'employees.read_compensation';
reset role;
set local role authenticated;
set local request.jwt.claims to
  '{"sub":"11111111-1111-1111-1111-111111111103","role":"authenticated"}';

select throws_ok(
  $$select public.generate_letter(
      '1f000007-0000-0000-0000-000000000002',
      (select id from public.employees
        where company_id = '22222222-2222-2222-2222-222222222211'
          and employee_number = 'ACA-0002'))$$,
  '42501', null,
  'Generating a letter that discloses pay needs the compensation permission');

select lives_ok(
  $$select public.generate_letter(
      '1f000007-0000-0000-0000-000000000001',
      (select id from public.employees
        where company_id = '22222222-2222-2222-2222-222222222211'
          and employee_number = 'ACA-0002'))$$,
  'A letter that does not disclose pay is unaffected by that permission');

select * from finish();
rollback;
