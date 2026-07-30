-- pgTAP: statutory rule model and commissioning controls.
--
-- The substantive question here is whether the system can tell the difference
-- between a figure somebody typed and a figure somebody is accountable for.
-- Everything else follows from that: the AIDS levy base, the separation of
-- duties, and every gate between a calculation and a payment. Rolls back.
begin;
create extension if not exists pgtap with schema extensions;

select plan(48);

set local role authenticated;
set local request.jwt.claims to
  '{"sub":"11111111-1111-1111-1111-111111111101","role":"authenticated"}';

-- A statutory instrument is a commissioning document, not an employee document:
-- public.documents requires an employee_id and is scoped to that employee, so
-- the payroll manager could not even see one they had just attached.
insert into public.commissioning_documents
  (kind, title, reference, issuing_body, published_on, physical_location, uploaded_by)
values ('statutory_instrument', 'Suite fixture instrument', 'SUITE-FIXTURE',
        'Test', current_date - 90, 'test fixture',
        '11111111-1111-1111-1111-111111111101');


-- ---------------------------------------------------------------------------
-- The rules are distinct, and say what they are charged on
-- ---------------------------------------------------------------------------
select is(
  (select count(*)::int from public.statutory_rule_types
   where code in ('PAYE','AIDS_LEVY','NSSA_POBS','ZIMDEF_TRAINING_LEVY','NEC_OR_INDUSTRY_RULE')),
  5, 'The five Zimbabwean statutory rule types exist as distinct types');

-- The correction that prompted this work.
select is(
  (select default_calculation_base from public.statutory_rule_types where code = 'AIDS_LEVY'),
  'tax_after_credits',
  'The AIDS levy is charged on PAYE after credits, not on gross salary');

select is(
  (select resolution from public.statutory_calculation_bases where code = 'tax_after_credits'),
  'rule_result_after_credits',
  'tax_after_credits resolves from a rule result net of credits');

select ok(
  not (select has_employee_component from public.statutory_rule_types
       where code = 'ZIMDEF_TRAINING_LEVY'),
  'ZIMDEF has no employee component');

select is(
  (select scope from public.statutory_rule_types where code = 'ZIMDEF_TRAINING_LEVY'),
  'per_run', 'ZIMDEF is charged once per run, not per employee');

select is(
  (select default_calculation_base from public.statutory_rule_types
   where code = 'ZIMDEF_TRAINING_LEVY'),
  'wage_bill', 'ZIMDEF is charged on the gross wage bill');

select ok(
  (select requires_ceiling from public.statutory_rule_types where code = 'NSSA_POBS'),
  'NSSA declares that it needs an insurable earnings ceiling');

select ok(
  (select is_company_specific from public.statutory_rule_types
   where code = 'NEC_OR_INDUSTRY_RULE'),
  'NEC is company-specific rather than assumed group-wide');

-- Ordering is data. A rule that reduces taxable pay must precede income tax,
-- and a charge on the tax result must follow it.
select ok(
  (select calculation_sequence from public.statutory_rule_types where code = 'NSSA_POBS')
  < (select calculation_sequence from public.statutory_rule_types where code = 'PAYE'),
  'NSSA is calculated before PAYE, because it reduces taxable pay');

select ok(
  (select calculation_sequence from public.statutory_rule_types where code = 'AIDS_LEVY')
  > (select calculation_sequence from public.statutory_rule_types where code = 'PAYE'),
  'The AIDS levy is calculated after PAYE, because it charges on the result');

-- Adding a statutory rule must not need a code change.
select lives_ok($$
  insert into public.statutory_rule_types
    (code, name, description, calculation_sequence, default_calculation_base,
     has_employee_component, has_employer_component, payslip_label)
  values ('TEST_NEW_LEVY', 'A levy invented by this test',
          'Proves a new statutory rule is a row rather than a code change.',
          35, 'gross', true, false, 'Test levy')
$$, 'A new statutory rule type can be added without changing any function');

-- ---------------------------------------------------------------------------
-- Everything starts uncommissioned
-- ---------------------------------------------------------------------------
select is(
  (select count(*)::int from public.statutory_rule_sets where not is_placeholder),
  0, 'No statutory rule is commissioned in the development database');

select is(
  (select count(*)::int from public.statutory_rule_sets where status <> 'draft'),
  0, 'Every seeded statutory rule is still a draft');

-- ---------------------------------------------------------------------------
-- PAYE bands are marginal, not whole-amount
-- ---------------------------------------------------------------------------
-- A progressive scale implemented as "find the band, apply its rate to the
-- whole amount" looks right in a spot-check and produces a cliff at every
-- boundary, where earning a cent more takes home substantially less.
select is(
  (select employee_amount from app.calc_statutory(
     (select r from public.statutory_rule_sets r where r.code = 'PAYE'), 500, 12)),
  40.00::numeric,
  'Only the excess above the threshold is taxed: 500 gives 40.00, not 100.00');

select ok(
  (select employee_amount from app.calc_statutory(
     (select r from public.statutory_rule_sets r where r.code = 'PAYE'), 1000.01, 12))
  - (select employee_amount from app.calc_statutory(
     (select r from public.statutory_rule_sets r where r.code = 'PAYE'), 1000, 12))
  < 0.01,
  'A cent over a band boundary costs a fraction of a cent, not a band''s worth');

select ok(
  (1000.01 - (select employee_amount from app.calc_statutory(
     (select r from public.statutory_rule_sets r where r.code = 'PAYE'), 1000.01, 12)))
  > (1000.00 - (select employee_amount from app.calc_statutory(
     (select r from public.statutory_rule_sets r where r.code = 'PAYE'), 1000, 12))),
  'Net pay rises when gross rises across a band boundary — no cliff');

-- ---------------------------------------------------------------------------
-- NEC is resolved per company
-- ---------------------------------------------------------------------------
-- Councils differ by industry and plenty of employers have none. A rule scoped
-- to one company must not reach another's employees.
insert into public.statutory_rule_sets
  (company_id, code, name, rule_type, kind, calculation, basis, calculation_base,
   currency_code, period_basis, pay_frequency, jurisdiction, employee_rate,
   employer_rate, effective_from, entered_by, source_reference, status,
   is_placeholder, is_active)
select c.id, 'NEC_SUITE_TEST', 'Suite NEC', 'NEC_OR_INDUSTRY_RULE', 'levy',
       'percentage', 'gross', 'gross', 'USD', 'period', 'monthly', 'ZW',
       1.5, 2.0, current_date - 365, '11111111-1111-1111-1111-111111111101',
       'Suite fixture', 'draft', true, true
from public.companies c where c.name = 'Acacia Retail';

select is(
  (select count(*)::int from app.resolve_statutory_rules(
     (select e.id from public.employees e
      join public.companies c on c.id = e.company_id
      where c.name = 'Acacia Retail' and e.employment_status = 'active'
      order by e.employee_number limit 1), current_date)
   where code = 'NEC_SUITE_TEST'),
  1, 'The company the NEC rule belongs to resolves it');

select is(
  (select count(*)::int from app.resolve_statutory_rules(
     (select e.id from public.employees e
      join public.companies c on c.id = e.company_id
      where c.name = 'Mopani Foods' and e.employment_status = 'active'
      order by e.employee_number limit 1), current_date)
   where code = 'NEC_SUITE_TEST'),
  0, 'Another company in the same group does not resolve it');

-- ---------------------------------------------------------------------------
-- Commissioning cannot be a formality
-- ---------------------------------------------------------------------------
select throws_ok($$
  update public.statutory_rule_sets set status = 'verified' where code = 'PAYE'
$$, 'P0001', null, 'A placeholder cannot be verified');

-- Fictional configuration must never reach a commissioned state, whatever else
-- is true about it.
select throws_ok($$
  update public.statutory_rule_sets
  set is_placeholder = false, status = 'verified'
  where code = 'NSSA_POBS'
$$, 'P0001', null, 'A test record cannot be verified even once it is not a placeholder');

select throws_ok($$
  update public.statutory_rule_sets set environment_scope = 'production'
  where code = 'NSSA_POBS'
$$, 'P0001', null, 'A test record cannot be scoped to production');

select throws_ok($$
  update public.statutory_rule_sets set status = 'approved' where code = 'PAYE'
$$, 'P0001', null, 'A draft cannot jump straight to approved');

-- Give it a real source so the remaining objections are about people.
-- Migration 91 marks every rule in this database as a test record and 92
-- requires the instrument itself to be attached, so both have to be satisfied
-- before the three-person checks are what is being tested.
update public.statutory_rule_sets set
  is_placeholder = false,
  is_test = false,
  source_reference = 'Test Finance Act, Schedule 3',
  source_document = 'test-instrument.pdf',
  source_document_id = (select id from public.commissioning_documents
                        where reference = 'SUITE-FIXTURE'),
  source_published_date = current_date - 30,
  entered_by = '11111111-1111-1111-1111-111111111101'
where code = 'PAYE';

select throws_ok($$
  update public.statutory_rule_sets
  set status = 'verified',
      verified_by = '11111111-1111-1111-1111-111111111101'
  where code = 'PAYE'
$$, 'P0001', null,
  'The person who entered a statutory figure cannot also verify it');

select lives_ok($$
  update public.statutory_rule_sets
  set status = 'verified',
      verified_by = '11111111-1111-1111-1111-111111111102'
  where code = 'PAYE'
$$, 'A second person can verify it');

select throws_ok($$
  update public.statutory_rule_sets
  set status = 'approved',
      approved_by = '11111111-1111-1111-1111-111111111102'
  where code = 'PAYE'
$$, 'P0001', null,
  'The verifier cannot also approve it');

select lives_ok($$
  update public.statutory_rule_sets
  set status = 'approved',
      approved_by = '11111111-1111-1111-1111-111111111103'
  where code = 'PAYE'
$$, 'A third person can approve it');

select ok(
  (select approved_at is not null from public.statutory_rule_sets where code = 'PAYE'),
  'Approval stamps the time');

-- Forward only.
select throws_ok($$
  update public.statutory_rule_sets set status = 'draft' where code = 'PAYE'
$$, 'P0001', null, 'An approved rule cannot be quietly returned to draft');

-- ---------------------------------------------------------------------------
-- Editing an approved rate is detectable
-- ---------------------------------------------------------------------------
-- This test mutates tax bands, which is exactly the kind of fixture damage that
-- makes later assertions depend on test order. It therefore operates on its own
-- throwaway rule set. An earlier version tampered with the shared PAYE rule and
-- silently shifted the scale under every assertion that followed — the PAYE
-- band tests had to be moved above it to pass, which is test order deciding
-- correctness rather than the code being right.
insert into public.statutory_rule_sets
  (code, name, rule_type, kind, calculation, basis, calculation_base,
   currency_code, period_basis, pay_frequency, jurisdiction, effective_from,
   entered_by, verified_by, source_reference, source_document,
   source_published_date, status, is_placeholder, is_test, is_active)
values ('TAMPER_FIXTURE', 'Isolated fixture for the tamper test', 'PAYE',
        'income_tax', 'progressive_bands', 'taxable_gross', 'taxable_income',
        'USD', 'period', 'monthly', 'ZW', current_date - 400,
        '11111111-1111-1111-1111-111111111101',
        '11111111-1111-1111-1111-111111111102',
        'Isolated tamper fixture', 'tamper-fixture.pdf', current_date - 400,
        'draft', false, false, false);

insert into public.tax_bands (rule_set_id, band_order, lower_bound, upper_bound, rate_percent)
select id, 1, 0, 1000, 10 from public.statutory_rule_sets where code = 'TAMPER_FIXTURE';

update public.statutory_rule_sets set
  source_document_id = (select id from public.commissioning_documents
                        where reference = 'SUITE-FIXTURE'),
  status = 'verified'
where code = 'TAMPER_FIXTURE';
update public.statutory_rule_sets set
  status = 'approved', approved_by = '11111111-1111-1111-1111-111111111103'
where code = 'TAMPER_FIXTURE';

select ok(
  not app.statutory_rule_tampered(
    (select id from public.statutory_rule_sets where code = 'TAMPER_FIXTURE')),
  'A freshly approved rule is not flagged as tampered');

update public.tax_bands set rate_percent = rate_percent + 5
 where rule_set_id = (select id from public.statutory_rule_sets where code = 'TAMPER_FIXTURE')
   and band_order = 1;

select ok(
  app.statutory_rule_tampered(
    (select id from public.statutory_rule_sets where code = 'TAMPER_FIXTURE')),
  'Changing a band after approval is detected by the checksum');

-- The shared PAYE scale must be exactly what it was before the tamper test.
-- This is the assertion that makes order irrelevant: if a future fixture damages
-- the shared bands, this fails here rather than surfacing as a wrong figure in
-- an unrelated test twenty lines later.
select is(
  (select employee_amount from app.calc_statutory(
     (select r from public.statutory_rule_sets r where r.code = 'PAYE'), 500, 12)),
  40.00::numeric,
  'The shared PAYE scale is unchanged by the tamper test — order does not matter');

select is(
  (select employee_amount from app.calc_statutory(
     (select r from public.statutory_rule_sets r where r.code = 'PAYE'), 2000, 12)),
  390.00::numeric,
  'And still correct further up the scale');

-- ---------------------------------------------------------------------------
-- The gates
-- ---------------------------------------------------------------------------
select ok(
  (select count(*) from app.uncommissioned_rules_for_run(
     (select id from public.payroll_runs order by created_at desc limit 1))) > 0,
  'The seeded run is calculated on uncommissioned rules');

select is(
  public.payroll_run_disclaimer(
    (select id from public.payroll_runs order by created_at desc limit 1)),
  'TEST PAYROLL — NOT FOR PAYMENT OR STATUTORY SUBMISSION',
  'A run on uncommissioned rates is marked as a test');

select throws_ok($$
  update public.payroll_runs set status = 'approved'
  where id = (select id from public.payroll_runs order by created_at desc limit 1)
$$, 'P0001', null, 'Payroll approval is blocked');

select throws_ok($$
  update public.payroll_runs set status = 'locked'
  where id = (select id from public.payroll_runs order by created_at desc limit 1)
$$, 'P0001', null, 'Payroll locking is blocked');

select throws_ok($$
  update public.payroll_runs set status = 'paid'
  where id = (select id from public.payroll_runs order by created_at desc limit 1)
$$, 'P0001', null, 'Marking payroll paid is blocked');

-- No payslips have been issued for the seeded run, so publication has to be
-- tested by issuing one — which is the real path anyway.
select throws_ok($$
  insert into public.payslips
    (run_id, snapshot_id, employee_id, company_id, period_code,
     payslip_number, published)
  select r.id, s.id, s.employee_id, r.company_id, r.reference,
         'TEST-PAYSLIP-001', true
  from public.payroll_runs r
  join public.payroll_employee_snapshots s on s.run_id = r.id
  order by r.created_at desc limit 1
$$, 'P0001', null, 'Payslip publication is blocked');

select throws_ok($$
  insert into public.bank_payment_batches (company_id, run_id, reference, currency_code, status)
  select company_id, id, 'TEST-BLOCK', currency_code, 'draft'
  from public.payroll_runs order by created_at desc limit 1
$$, 'P0001', null, 'Bank payment file generation is blocked');

select throws_ok($$
  insert into public.statutory_returns
    (company_id, run_id, rule_type, period_code, period_start, period_end,
     currency_code, status)
  select company_id, id, 'PAYE', 'TEST-01', current_date - 30, current_date,
         currency_code, 'generated'
  from public.payroll_runs order by created_at desc limit 1
$$, 'P0001', null, 'Statutory return generation is blocked');

-- Calculation itself is not blocked: a preview is useful, provided it is
-- marked, and blocking it would stop anybody testing a configuration.
select lives_ok($$
  update public.payroll_runs set notes = 'preview still permitted'
  where id = (select id from public.payroll_runs order by created_at desc limit 1)
$$, 'A run on uncommissioned rates can still be edited and previewed');

-- ---------------------------------------------------------------------------
-- The recorded basis is the one actually charged on
-- ---------------------------------------------------------------------------
-- A deduction line has to reconcile on its own terms. Recording pre-cap
-- earnings next to a capped amount makes the line imply a rate nobody set,
-- which is how a correct payroll becomes an unanswerable query. Found by
-- scripts/verify-nssa-ceiling.mjs.
select is(
  (select count(*)::int
   from public.payroll_deductions d
   join public.statutory_rule_sets r on r.id = d.rule_set_id
   where r.ceiling_amount is not null
     and d.basis_amount > r.ceiling_amount + 0.005),
  0, 'No deduction records a basis above the rule ceiling it was capped by');

select is(
  (select count(*)::int
   from public.payroll_employer_contributions c
   join public.statutory_rule_sets r on r.id = c.rule_set_id
   where r.ceiling_amount is not null
     and c.basis_amount > r.ceiling_amount + 0.005),
  0, 'Nor does any employer contribution');

-- A wage-bill levy belongs to the run. If one is ever attached to a snapshot
-- it has been charged to a person, which is the failure that matters.
select is(
  (select count(*)::int
   from public.payroll_employer_contributions c
   join public.statutory_rule_sets r on r.id = c.rule_set_id
   join public.statutory_rule_types t on t.code = r.rule_type
   where t.scope = 'per_run' and c.snapshot_id is not null),
  0, 'No per-run employer levy is attributed to an individual employee');

-- ---------------------------------------------------------------------------
-- Travel is commissioned separately from statute
-- ---------------------------------------------------------------------------
select ok(
  (select count(*) from app.uncommissioned_travel_rates(
     '22222222-2222-2222-2222-222222222211')) > 0,
  'Travel rates are reported as uncommissioned in their own right');

select throws_ok($$
  update public.per_diem_rates set status = 'verified'
  where destination_type = 'domestic'
$$, 'P0001', null,
  'A placeholder travel rate cannot be verified either');

-- The go-live gate separates the two, because they are fixed by different
-- people using different documents.
select ok(
  (select count(*) from app.production_readiness()
   where area = 'payroll' and severity = 'blocker') >= 3,
  'The gate reports uncommissioned statutory rules as payroll blockers');

select ok(
  (select count(*) from app.production_readiness()
   where area = 'expenses' and severity = 'blocker') >= 5,
  'The gate reports uncommissioned travel rates as expense blockers');

select * from finish();
rollback;
