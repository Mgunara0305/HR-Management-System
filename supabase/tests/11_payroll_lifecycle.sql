-- pgTAP: payroll lifecycle — submit/approve/lock/pay, separation of duties,
-- immutability of locked results, controlled reopen, source consumption,
-- and output generation. Rolls back.
begin;
create extension if not exists pgtap with schema extensions;

select plan(30);

set local role authenticated;
-- Blessing Dube (payroll manager) prepares
set local request.jwt.claims to
  '{"sub":"11111111-1111-1111-1111-111111111104","role":"authenticated"}';

-- A statutory instrument is a commissioning document, not an employee document:
-- public.documents requires an employee_id and is scoped to that employee, so
-- the payroll manager could not even see one they had just attached.
insert into public.commissioning_documents
  (kind, title, reference, issuing_body, published_on, physical_location, uploaded_by)
values ('statutory_instrument', 'Suite fixture instrument', 'SUITE-FIXTURE',
        'Test', current_date - 90, 'test fixture',
        '11111111-1111-1111-1111-111111111101');


-- Commission the statutory rules inside this transaction. Everything from
-- approval onwards is blocked while a rule is a placeholder (asserted in
-- suite 29), so a lifecycle test has to start from commissioned rules — and
-- doing it here also proves the gate lets a properly commissioned run
-- through, rather than only proving that it blocks.
update public.statutory_rule_sets set
  is_placeholder = false,
  is_test = false,
  source_reference = 'Test instrument for the lifecycle suite',
  source_document = 'lifecycle-test.pdf',
  source_document_id = (select id from public.commissioning_documents
                        where reference = 'SUITE-FIXTURE'),
  source_published_date = current_date - 60,
  entered_by = '11111111-1111-1111-1111-111111111101';
update public.statutory_rule_sets set
  status = 'verified', verified_by = '11111111-1111-1111-1111-111111111102';
update public.statutory_rule_sets set
  status = 'approved', approved_by = '11111111-1111-1111-1111-111111111103';

select lives_ok(
  $$select public.calculate_payroll_run('f1000004-0000-0000-0000-000000000001')$$,
  'Run calculates');

select is(
  (select status from public.payroll_runs
   where id = 'f1000004-0000-0000-0000-000000000001'),
  'calculated', 'Status becomes calculated');

-- Cannot skip straight to approval
select throws_ok(
  $$select public.transition_payroll_run(
      'f1000004-0000-0000-0000-000000000001', 'approve')$$,
  '22000', null, 'A calculated run cannot be approved before submission');

-- Blockers stop submission
insert into public.payroll_exceptions (run_id, code, severity, message)
values ('f1000004-0000-0000-0000-000000000001', 'TEST_BLOCKER', 'blocker',
        'Synthetic blocker for testing');

select throws_ok(
  $$select public.transition_payroll_run(
      'f1000004-0000-0000-0000-000000000001', 'submit')$$,
  '22000', null, 'Unresolved blocker exceptions prevent submission');

update public.payroll_exceptions set status = 'acknowledged'
 where run_id = 'f1000004-0000-0000-0000-000000000001'
   and code = 'TEST_BLOCKER';

select is(
  public.transition_payroll_run('f1000004-0000-0000-0000-000000000001', 'submit'),
  'submitted', 'Submission succeeds once blockers are acknowledged');

-- Separation of duties: the submitter cannot approve
select throws_ok(
  $$select public.transition_payroll_run(
      'f1000004-0000-0000-0000-000000000001', 'approve')$$,
  '42501', 'The person who submitted a payroll run cannot approve it',
  'The preparer cannot approve their own run');

-- Payroll officer lacks payroll.approve entirely
set local request.jwt.claims to
  '{"sub":"11111111-1111-1111-1111-111111111103","role":"authenticated"}';
select ok(
  not app.has_permission_in_company('payroll.approve',
    '22222222-2222-2222-2222-222222222211'),
  'Company HR does not hold payroll approval');

-- Super admin approves (a different person from the submitter)
set local request.jwt.claims to
  '{"sub":"11111111-1111-1111-1111-111111111101","role":"authenticated"}';

select is(
  public.transition_payroll_run('f1000004-0000-0000-0000-000000000001', 'approve'),
  'approved', 'A different authorised person approves the run');

select is(
  public.transition_payroll_run('f1000004-0000-0000-0000-000000000001', 'lock'),
  'locked', 'The approved run locks');

-- ---------------------------------------------------------------------------
-- Locked results are immutable
-- ---------------------------------------------------------------------------
select throws_ok(
  $$update public.payroll_employee_snapshots set net_pay = 1
    where run_id = 'f1000004-0000-0000-0000-000000000001'$$,
  '42501', null, 'Locked snapshots cannot be edited');

select throws_ok(
  $$delete from public.payroll_earnings
    where run_id = 'f1000004-0000-0000-0000-000000000001'$$,
  '42501', null, 'Locked earning lines cannot be deleted');

select throws_ok(
  $$insert into public.payroll_deductions
      (snapshot_id, run_id, deduction_type_id, code, description, amount)
    select s.id, s.run_id, 'd1000004-0000-0000-0000-000000000001', 'HACK', 'x', 1
    from public.payroll_employee_snapshots s
    where s.run_id = 'f1000004-0000-0000-0000-000000000001' limit 1$$,
  '42501', null, 'No new deduction can be inserted into a locked run');

select throws_ok(
  $$select public.calculate_payroll_run('f1000004-0000-0000-0000-000000000001')$$,
  '22000', null, 'A locked run cannot be recalculated');

-- The rates behind a locked payslip are frozen too, or the result could not be
-- reproduced. Enforced by trigger so it holds for a configure-only user who
-- cannot read payroll_deductions and would see nothing to guard against.
select throws_ok(
  $$update public.tax_bands set rate_percent = 99
    where rule_set_id = 'a1000004-0000-0000-0000-000000000001'$$,
  '42501', null, 'Tax bands that priced a locked run cannot be edited');

select throws_ok(
  $$update public.statutory_rule_sets set employee_rate = 99
    where id = 'a1000004-0000-0000-0000-000000000001'$$,
  '42501', null, 'Rule figures that priced a locked run cannot be edited');

select lives_ok(
  $$update public.statutory_rule_sets set source_reference = 'Updated citation'
    where id = 'a1000004-0000-0000-0000-000000000001'$$,
  'Documentation fields remain editable on a version that priced a locked run');

-- Overtime consumed by the run is locked against re-use
select is(
  (select count(*)::int from public.overtime_records o
   join public.payroll_source_links sl on sl.source_id = o.id
   where sl.run_id = 'f1000004-0000-0000-0000-000000000001'
     and sl.source_type = 'overtime_record' and not o.locked_by_payroll),
  0, 'Overtime consumed by the run is locked by payroll');

-- Loan repayment posted exactly once
select is(
  (select count(*)::int from public.loan_repayments
   where payroll_run_id = 'f1000004-0000-0000-0000-000000000001'),
  1, 'Locking posts the loan repayment once');

select is(
  (select balance from public.employee_loans
   where id = 'ac000004-0000-0000-0000-000000000001'),
  945.00::numeric, 'Loan balance reduces by the instalment (1050 - 105)');

-- ---------------------------------------------------------------------------
-- Outputs
-- ---------------------------------------------------------------------------
set local request.jwt.claims to
  '{"sub":"11111111-1111-1111-1111-111111111104","role":"authenticated"}';

select is(
  public.generate_payslips('f1000004-0000-0000-0000-000000000001'),
  32, 'A payslip is generated for every employee in the run');

set local request.jwt.claims to
  '{"sub":"11111111-1111-1111-1111-111111111101","role":"authenticated"}';

select ok(
  public.publish_payslips('f1000004-0000-0000-0000-000000000001') = 32,
  'Publishing releases every payslip');

select isnt(
  public.generate_bank_batch('f1000004-0000-0000-0000-000000000001'),
  null, 'A bank payment batch is generated');

select is(
  (select item_count from public.bank_payment_batches
   where run_id = 'f1000004-0000-0000-0000-000000000001'),
  32, 'The bank batch has one line per paid employee');

select is(
  (select round(total_amount, 2) from public.bank_payment_batches
   where run_id = 'f1000004-0000-0000-0000-000000000001'),
  (select round(total_net, 2) from public.payroll_runs
   where id = 'f1000004-0000-0000-0000-000000000001'),
  'The bank batch total equals the run net total');

select isnt(
  public.generate_payroll_journal('f1000004-0000-0000-0000-000000000001'),
  null, 'An accounting journal is generated');

select ok(
  (select abs(total_debit - total_credit) < 0.01
   from public.accounting_journals
   where run_id = 'f1000004-0000-0000-0000-000000000001'),
  'The generated journal balances');

-- ---------------------------------------------------------------------------
-- Controlled reopen
-- ---------------------------------------------------------------------------
select throws_ok(
  $$select public.transition_payroll_run(
      'f1000004-0000-0000-0000-000000000001', 'reopen', 'oops')$$,
  '22000', null, 'Reopening requires a substantial reason');

-- Company HR holds no payroll permissions at all
set local request.jwt.claims to
  '{"sub":"11111111-1111-1111-1111-111111111103","role":"authenticated"}';

select throws_ok(
  $$select public.transition_payroll_run(
      'f1000004-0000-0000-0000-000000000001', 'reopen',
      'Correcting an allowance that was captured late')$$,
  '42501', null, 'Reopening requires the reopen permission');

set local request.jwt.claims to
  '{"sub":"11111111-1111-1111-1111-111111111101","role":"authenticated"}';

select is(
  public.transition_payroll_run('f1000004-0000-0000-0000-000000000001',
    'reopen', 'Correcting an allowance that was captured late'),
  'draft', 'An authorised reopen returns the run to draft');

select is(
  (select count(*)::int from public.payroll_run_versions
   where run_id = 'f1000004-0000-0000-0000-000000000001'),
  1, 'Reopening preserves the previous version with its totals');

select * from finish();
rollback;
