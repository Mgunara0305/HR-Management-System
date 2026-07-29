-- pgTAP: Phase 7 assets and expenses — one holder per asset, acknowledgement
-- as the employee's own act, cost recovery as a recorded decision, and
-- expense lines priced by the database from effective-dated rates. Rolls back.
--
-- Independent manual calculation for the seeded claim EXP-2026-001:
--   per diem  4 days x 45.00 (domestic rate)                    = 180.00
--   mileage   500 km x 0.45 + 380 km x 0.25 (taper at 500 km)
--             = 225.00 + 95.00                                  = 320.00
--   receipt   as entered                                        = 240.00
--                                                        total  = 740.00
begin;
create extension if not exists pgtap with schema extensions;

select plan(27);

set local role authenticated;
-- Rudo Chikafu holds assets.manage and expenses.manage for Acacia.
set local request.jwt.claims to
  '{"sub":"11111111-1111-1111-1111-111111111103","role":"authenticated"}';

-- ---------------------------------------------------------------------------
-- Expense pricing comes from the rates, not the claimant
-- ---------------------------------------------------------------------------
select is(
  (select amount_claimed from public.expense_lines
   where claim_id = '18000007-0000-0000-0000-000000000001'
     and line_type = 'per_diem'),
  180.00::numeric, 'Per diem is days times the rate in force on the date');

select is(
  (select amount_claimed from public.expense_lines
   where claim_id = '18000007-0000-0000-0000-000000000001'
     and line_type = 'mileage'),
  320.00::numeric, 'Mileage applies the taper above the configured threshold');

select is(
  (select total_claimed from public.expense_claims
   where id = '18000007-0000-0000-0000-000000000001'),
  740.00::numeric, 'The claim total is the sum of its priced lines');

-- Whatever amount a claimant sends for a priced line is overwritten.
update public.expense_lines set amount_claimed = 9999
 where claim_id = '18000007-0000-0000-0000-000000000001'
   and line_type = 'per_diem';

select is(
  (select amount_claimed from public.expense_lines
   where claim_id = '18000007-0000-0000-0000-000000000001'
     and line_type = 'per_diem'),
  180.00::numeric, 'A claimant cannot set the amount on a per diem line');

select throws_ok(
  $$insert into public.expense_lines
      (claim_id, category_id, line_type, expense_date, description,
       amount_claimed, currency_code)
    values ('18000007-0000-0000-0000-000000000001',
            '16000007-0000-0000-0000-000000000003', 'per_diem', '2026-07-14',
            'No days given', 0, 'USD')$$,
  '22000', 'A per diem line needs the number of days',
  'A per diem line without days is refused');

-- ---------------------------------------------------------------------------
-- Duplicate detection warns rather than blocks
-- ---------------------------------------------------------------------------
select lives_ok(
  $$insert into public.expense_lines
      (claim_id, category_id, line_type, expense_date, description,
       merchant, amount_claimed, currency_code)
    values ('18000007-0000-0000-0000-000000000001',
            '16000007-0000-0000-0000-000000000002', 'receipt', '2026-07-13',
            'Three nights, Bulawayo (second copy)', 'Rainbow Hotel', 240, 'USD')$$,
  'A duplicate-looking line is accepted rather than blocked');

select ok(
  (select is_duplicate_suspected from public.expense_lines
   where claim_id = '18000007-0000-0000-0000-000000000001'
     and description like '%second copy%'),
  'A duplicate-looking line is flagged for the reviewer');

select isnt(
  (select duplicate_of_line_id from public.expense_lines
   where claim_id = '18000007-0000-0000-0000-000000000001'
     and description like '%second copy%'),
  null, 'The flag points at the line it matches');

-- ---------------------------------------------------------------------------
-- Approval
--
-- The self-approval check runs first in the function, so these gates are
-- exercised by somebody who is not the claimant.
-- ---------------------------------------------------------------------------
set local request.jwt.claims to
  '{"sub":"11111111-1111-1111-1111-111111111101","role":"authenticated"}';

select throws_ok(
  $$select public.decide_expense_claim(
      '18000007-0000-0000-0000-000000000001', 'approve')$$,
  '22000', null, 'A claim with unreviewed lines cannot be approved');

-- Review every line, but leave a required receipt missing.
update public.expense_lines
   set amount_approved = amount_claimed
 where claim_id = '18000007-0000-0000-0000-000000000001';

select throws_ok(
  $$select public.decide_expense_claim(
      '18000007-0000-0000-0000-000000000001', 'approve')$$,
  '22000', null, 'A claim missing a required receipt cannot be approved');

-- Rather than attach documents, relax the receipt requirement on the
-- categories — the same effect a configuration change would have, and the
-- point being tested is the approval gate, not document storage.
update public.expense_categories set requires_receipt = false
 where id in ('16000007-0000-0000-0000-000000000001',
              '16000007-0000-0000-0000-000000000002',
              '16000007-0000-0000-0000-000000000004');

-- The claim was raised by ACA-0002, who is Rudo herself, so she cannot decide
-- it however many permissions she holds.
set local request.jwt.claims to
  '{"sub":"11111111-1111-1111-1111-111111111103","role":"authenticated"}';

select throws_ok(
  $$select public.decide_expense_claim(
      '18000007-0000-0000-0000-000000000001', 'approve')$$,
  '42501', 'You cannot approve your own expense claim',
  'Nobody decides their own expense claim');

-- Somebody else can.
set local request.jwt.claims to
  '{"sub":"11111111-1111-1111-1111-111111111101","role":"authenticated"}';

select is(
  public.decide_expense_claim('18000007-0000-0000-0000-000000000001', 'approve'),
  'approved', 'A fully reviewed claim is approved by someone other than the claimant');

select throws_ok(
  $$update public.expense_lines set amount_approved = 1
    where claim_id = '18000007-0000-0000-0000-000000000001'$$,
  '42501', null, 'An approved claim''s lines cannot be changed');

-- ---------------------------------------------------------------------------
-- Assets
-- ---------------------------------------------------------------------------
set local request.jwt.claims to
  '{"sub":"11111111-1111-1111-1111-111111111101","role":"authenticated"}';

select is(
  (select status from public.assets
   where id = '12000007-0000-0000-0000-000000000001'),
  'assigned', 'Issuing an asset marks it assigned');

select throws_ok(
  $$insert into public.asset_assignments
      (company_id, asset_id, employee_id, status)
    select '22222222-2222-2222-2222-222222222211',
           '12000007-0000-0000-0000-000000000001', e.id, 'issued'
    from public.employees e
    where e.company_id = '22222222-2222-2222-2222-222222222211'
      and e.employee_number = 'ACA-0004'$$,
  '23505', null, 'An asset cannot be held by two people at once');

update public.assets set status = 'in_repair'
 where id = '12000007-0000-0000-0000-000000000002';

select throws_ok(
  $$insert into public.asset_assignments
      (company_id, asset_id, employee_id, status)
    select '22222222-2222-2222-2222-222222222211',
           '12000007-0000-0000-0000-000000000002', e.id, 'issued'
    from public.employees e
    where e.company_id = '22222222-2222-2222-2222-222222222211'
      and e.employee_number = 'ACA-0004'$$,
  '22000', null, 'An asset that is not available cannot be issued');

-- Returning it makes it available again and records the condition.
update public.asset_assignments
   set status = 'returned', returned_on = current_date,
       condition_on_return = 'fair'
 where id = '13000007-0000-0000-0000-000000000001';

select is(
  (select status from public.assets
   where id = '12000007-0000-0000-0000-000000000001'),
  'available', 'Returning an asset makes it available again');

select is(
  (select condition from public.assets
   where id = '12000007-0000-0000-0000-000000000001'),
  'fair', 'The condition recorded on return is carried to the asset');

-- ---------------------------------------------------------------------------
-- Acknowledgement is the employee's own act
-- ---------------------------------------------------------------------------
set local request.jwt.claims to
  '{"sub":"11111111-1111-1111-1111-111111111106","role":"authenticated"}';

select isnt(
  public.acknowledge_asset_assignment('13000007-0000-0000-0000-000000000002',
    'Collected the key set from the branch office.'),
  null, 'An employee can acknowledge an item issued to them');

select ok(
  (select acknowledged_at is not null from public.asset_assignments
   where id = '13000007-0000-0000-0000-000000000002'),
  'The acknowledgement is recorded on the assignment');

select is(
  (select count(*)::int from public.outstanding_assets(
     (select id from public.employees
       where company_id = '22222222-2222-2222-2222-222222222211'
         and employee_number = 'ACA-0004'))),
  1, 'The employee still holds one item');

-- ---------------------------------------------------------------------------
-- Cost recovery is a decision, with reasoning and a frozen amount
-- ---------------------------------------------------------------------------
set local request.jwt.claims to
  '{"sub":"11111111-1111-1111-1111-111111111101","role":"authenticated"}';

select throws_ok(
  $$insert into public.asset_incidents
      (company_id, asset_id, incident_type, description,
       estimated_cost, recovery_decision, recovery_amount)
    values ('22222222-2222-2222-2222-222222222211',
            '12000007-0000-0000-0000-000000000003', 'loss',
            'Key set not returned', 25, 'full_recovery', 25)$$,
  '22000', null, 'Recovering a cost requires recorded reasoning');

select throws_ok(
  $$insert into public.asset_incidents
      (company_id, asset_id, incident_type, description,
       estimated_cost, recovery_decision, recovery_amount, recovery_reason)
    values ('22222222-2222-2222-2222-222222222211',
            '12000007-0000-0000-0000-000000000003', 'loss',
            'Key set not returned', 25, 'full_recovery', 400,
            'Replacement of the branch key set and lock change.')$$,
  '22000', null, 'The amount recovered cannot exceed the estimated cost');

select lives_ok(
  $$insert into public.asset_incidents
      (id, company_id, asset_id, incident_type, description, estimated_cost,
       recovery_decision, recovery_amount, recovery_reason, decided_at)
    values ('21000007-0000-0000-0000-000000000001',
            '22222222-2222-2222-2222-222222222211',
            '12000007-0000-0000-0000-000000000003', 'loss',
            'Key set not returned after the branch move', 90,
            'partial_recovery', 45,
            'Half the replacement cost, agreed with the employee.', now())$$,
  'A reasoned recovery decision within the estimated cost is accepted');

select throws_ok(
  $$update public.asset_incidents set recovery_amount = 90
    where id = '21000007-0000-0000-0000-000000000001'$$,
  '42501', null, 'A recovery decision cannot be quietly increased afterwards');

-- ---------------------------------------------------------------------------
-- Rates are effective-dated and carry their provenance
-- ---------------------------------------------------------------------------
select ok(
  (select count(*) from public.per_diem_rates
   where company_id = '22222222-2222-2222-2222-222222222211'
     and source_reference is not null) >= 3,
  'Every seeded per diem rate carries a source reference');

select ok(
  (select source_reference like '%PLACEHOLDER%' from public.mileage_rates
   where id = '15000007-0000-0000-0000-000000000001'),
  'The development rates are labelled as placeholders');

select * from finish();
rollback;
