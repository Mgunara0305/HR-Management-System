-- =============================================================================
-- Phase 7 / Migration 64: travel requests, advances, per diem, mileage,
-- expense claims, receipts, approval and reimbursement (EXP-001)
-- =============================================================================
--
-- Per diem and mileage rates are effective-dated configuration with an
-- approver, for the same reason statutory rates are (ADR-015): they change,
-- they differ by destination and vehicle, and a figure compiled into code
-- becomes an invisible assumption that quietly underpays or overpays people.
--
-- A claim is money paid to a person, so the controls mirror payroll: the
-- claimant cannot approve their own claim; an approved claim's amounts are
-- frozen; duplicates are detected and warned about rather than silently
-- allowed or silently blocked.

-- ---------------------------------------------------------------------------
-- Rates — data, not code
-- ---------------------------------------------------------------------------
create table public.per_diem_rates (
  id            uuid primary key default gen_random_uuid(),
  company_id    uuid not null references public.companies (id),
  destination_type text not null default 'domestic'
                check (destination_type in ('domestic','regional','international')),
  destination   text,
  grade_id      uuid references public.job_grades (id),
  daily_amount  numeric(16,2) not null check (daily_amount >= 0),
  currency_code text not null,
  -- Some organisations reduce the rate when accommodation or meals are provided.
  accommodation_provided_amount numeric(16,2),
  meals_provided_amount numeric(16,2),
  effective_from date not null,
  effective_to  date,
  source_reference text,
  approved_by   uuid references auth.users (id),
  approved_at   timestamptz,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now(),
  check (effective_to is null or effective_to >= effective_from)
);

create index idx_per_diem_rates_lookup
  on public.per_diem_rates (company_id, destination_type, effective_from desc);

create trigger trg_per_diem_rates_updated
  before update on public.per_diem_rates
  for each row execute function app.set_updated_at();

create table public.mileage_rates (
  id            uuid primary key default gen_random_uuid(),
  company_id    uuid not null references public.companies (id),
  vehicle_type  text not null default 'private_car'
                check (vehicle_type in
                  ('private_car','company_car','motorcycle','bicycle','other')),
  engine_size_cc integer,
  rate_per_km   numeric(10,4) not null check (rate_per_km >= 0),
  currency_code text not null,
  -- Many schemes taper after a threshold.
  threshold_km  numeric(10,2),
  rate_above_threshold numeric(10,4),
  effective_from date not null,
  effective_to  date,
  source_reference text,
  approved_by   uuid references auth.users (id),
  approved_at   timestamptz,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now(),
  check (effective_to is null or effective_to >= effective_from)
);

create index idx_mileage_rates_lookup
  on public.mileage_rates (company_id, vehicle_type, effective_from desc);

create trigger trg_mileage_rates_updated
  before update on public.mileage_rates
  for each row execute function app.set_updated_at();

create table public.expense_categories (
  id            uuid primary key default gen_random_uuid(),
  company_id    uuid references public.companies (id),
  code          text not null,
  name          text not null,
  description   text,
  requires_receipt boolean not null default true,
  receipt_threshold numeric(16,2),
  max_per_claim numeric(16,2),
  gl_account    text,
  is_taxable    boolean not null default false,
  is_archived   boolean not null default false,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now()
);

create unique index uq_expense_categories_scope_code
  on public.expense_categories
     (coalesce(company_id, '00000000-0000-0000-0000-000000000000'::uuid), code);

create trigger trg_expense_categories_updated
  before update on public.expense_categories
  for each row execute function app.set_updated_at();

-- ---------------------------------------------------------------------------
-- Travel requests and advances
-- ---------------------------------------------------------------------------
create table public.travel_requests (
  id            uuid primary key default gen_random_uuid(),
  company_id    uuid not null references public.companies (id),
  reference     text,
  employee_id   uuid not null references public.employees (id) on delete cascade,
  purpose       text not null,
  destination   text not null,
  destination_type text not null default 'domestic'
                check (destination_type in ('domestic','regional','international')),
  depart_on     date not null,
  return_on     date not null,
  transport_mode text,
  accommodation_required boolean not null default false,
  accommodation_provided boolean not null default false,
  meals_provided boolean not null default false,
  estimated_cost numeric(16,2),
  currency_code text,
  status        text not null default 'draft'
                check (status in
                  ('draft','submitted','approved','rejected','cancelled',
                   'completed','acquitted')),
  submitted_at  timestamptz,
  approved_by   uuid references auth.users (id),
  approved_at   timestamptz,
  decision_note text,
  created_by    uuid references auth.users (id),
  updated_by    uuid references auth.users (id),
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now(),
  unique (company_id, reference),
  check (return_on >= depart_on)
);

create index idx_travel_requests_employee
  on public.travel_requests (employee_id, status);

create trigger trg_travel_requests_updated
  before update on public.travel_requests
  for each row execute function app.set_updated_at();

create table public.travel_advances (
  id            uuid primary key default gen_random_uuid(),
  company_id    uuid not null references public.companies (id),
  travel_request_id uuid not null references public.travel_requests (id) on delete cascade,
  employee_id   uuid not null references public.employees (id) on delete cascade,
  amount        numeric(16,2) not null check (amount > 0),
  currency_code text not null,
  requested_on  date not null default current_date,
  paid_on       date,
  payment_reference text,
  -- An advance must be accounted for. Whatever is not spent comes back.
  acquitted_amount numeric(16,2) not null default 0,
  refunded_amount  numeric(16,2) not null default 0,
  status        text not null default 'requested'
                check (status in
                  ('requested','approved','paid','acquitted','partially_acquitted',
                   'refund_due','recovered','cancelled')),
  approved_by   uuid references auth.users (id),
  approved_at   timestamptz,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now()
);

create index idx_travel_advances_employee
  on public.travel_advances (employee_id, status);

create trigger trg_travel_advances_updated
  before update on public.travel_advances
  for each row execute function app.set_updated_at();

-- ---------------------------------------------------------------------------
-- Expense claims
-- ---------------------------------------------------------------------------
create table public.expense_claims (
  id            uuid primary key default gen_random_uuid(),
  company_id    uuid not null references public.companies (id),
  reference     text,
  employee_id   uuid not null references public.employees (id) on delete cascade,
  travel_request_id uuid references public.travel_requests (id),
  title         text not null,
  claim_period_start date,
  claim_period_end date,
  currency_code text not null,
  total_claimed numeric(16,2) not null default 0,
  total_approved numeric(16,2) not null default 0,
  advance_offset numeric(16,2) not null default 0,
  net_payable   numeric(16,2) not null default 0,
  status        text not null default 'draft'
                check (status in
                  ('draft','submitted','under_review','approved','partially_approved',
                   'rejected','paid','cancelled')),
  submitted_at  timestamptz,
  submitted_by  uuid references auth.users (id),
  approved_by   uuid references auth.users (id),
  approved_at   timestamptz,
  decision_note text,
  paid_on       date,
  payment_reference text,
  payroll_run_id uuid references public.payroll_runs (id),
  created_by    uuid references auth.users (id),
  updated_by    uuid references auth.users (id),
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now(),
  unique (company_id, reference)
);

create index idx_expense_claims_employee
  on public.expense_claims (employee_id, status);
create index idx_expense_claims_company
  on public.expense_claims (company_id, status);

create trigger trg_expense_claims_updated
  before update on public.expense_claims
  for each row execute function app.set_updated_at();

create table public.expense_lines (
  id            uuid primary key default gen_random_uuid(),
  claim_id      uuid not null references public.expense_claims (id) on delete cascade,
  category_id   uuid not null references public.expense_categories (id),
  line_type     text not null default 'receipt'
                check (line_type in ('receipt','per_diem','mileage','other')),
  expense_date  date not null,
  description   text not null,
  merchant      text,
  -- Receipt lines
  amount_claimed numeric(16,2) not null check (amount_claimed >= 0),
  currency_code text not null,
  exchange_rate numeric(18,8),
  amount_in_claim_currency numeric(16,2),
  -- Per diem lines
  per_diem_days numeric(6,2),
  per_diem_rate_id uuid references public.per_diem_rates (id),
  -- Mileage lines
  distance_km   numeric(10,2),
  mileage_rate_id uuid references public.mileage_rates (id),
  vehicle_registration text,
  journey_from  text,
  journey_to    text,
  -- Review
  receipt_document_id uuid references public.documents (id),
  amount_approved numeric(16,2),
  review_note   text,
  is_duplicate_suspected boolean not null default false,
  duplicate_of_line_id uuid references public.expense_lines (id),
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now()
);

create index idx_expense_lines_claim on public.expense_lines (claim_id);
create index idx_expense_lines_dedupe
  on public.expense_lines (expense_date, amount_claimed);

create trigger trg_expense_lines_updated
  before update on public.expense_lines
  for each row execute function app.set_updated_at();

-- ---------------------------------------------------------------------------
-- Rate resolution and line pricing — the database owns the arithmetic
-- ---------------------------------------------------------------------------
create or replace function app.resolve_per_diem_rate(
  p_company uuid,
  p_destination_type text,
  p_grade uuid,
  p_on_date date
) returns public.per_diem_rates
language sql
stable
security definer
set search_path = public, app, pg_temp
as $$
  select *
  from public.per_diem_rates r
  where r.company_id = p_company
    and r.destination_type = p_destination_type
    and r.effective_from <= p_on_date
    and (r.effective_to is null or r.effective_to >= p_on_date)
    and (r.grade_id is null or r.grade_id = p_grade)
  -- A grade-specific rate wins over the general one.
  order by (r.grade_id is not null) desc, r.effective_from desc
  limit 1;
$$;

create or replace function app.resolve_mileage_rate(
  p_company uuid,
  p_vehicle_type text,
  p_on_date date
) returns public.mileage_rates
language sql
stable
security definer
set search_path = public, app, pg_temp
as $$
  select *
  from public.mileage_rates r
  where r.company_id = p_company
    and r.vehicle_type = p_vehicle_type
    and r.effective_from <= p_on_date
    and (r.effective_to is null or r.effective_to >= p_on_date)
  order by r.effective_from desc
  limit 1;
$$;

-- Price a per diem or mileage line from the rate in force on its date. The
-- claimant never types the amount for these, so a rate change cannot be
-- applied selectively.
create or replace function app.price_expense_line()
returns trigger
language plpgsql
security definer
set search_path = public, app, pg_temp
as $$
declare
  v_claim   public.expense_claims;
  v_grade   uuid;
  v_travel  public.travel_requests;
  v_pd      public.per_diem_rates;
  v_mr      public.mileage_rates;
  v_amount  numeric;
  v_dest    text := 'domestic';
begin
  select * into v_claim from public.expense_claims where id = new.claim_id;

  if new.line_type = 'per_diem' then
    if coalesce(new.per_diem_days, 0) <= 0 then
      raise exception 'A per diem line needs the number of days'
        using errcode = '22000';
    end if;

    if v_claim.travel_request_id is not null then
      select * into v_travel from public.travel_requests
       where id = v_claim.travel_request_id;
      v_dest := coalesce(v_travel.destination_type, 'domestic');
    end if;

    select ea.job_grade_id into v_grade
    from public.employee_assignments ea
    where ea.employee_id = v_claim.employee_id and ea.effective_to is null
    order by ea.effective_from desc limit 1;

    v_pd := app.resolve_per_diem_rate(v_claim.company_id, v_dest, v_grade,
                                      new.expense_date);
    if v_pd.id is null then
      raise exception 'No per diem rate is configured for % travel on %.',
        v_dest, new.expense_date using errcode = '22000';
    end if;

    v_amount := v_pd.daily_amount;
    if coalesce(v_travel.accommodation_provided, false)
       and v_pd.accommodation_provided_amount is not null then
      v_amount := v_pd.accommodation_provided_amount;
    end if;
    if coalesce(v_travel.meals_provided, false)
       and v_pd.meals_provided_amount is not null then
      v_amount := least(v_amount, v_pd.meals_provided_amount);
    end if;

    new.per_diem_rate_id := v_pd.id;
    new.currency_code := v_pd.currency_code;
    new.amount_claimed := round(v_amount * new.per_diem_days, 2);

  elsif new.line_type = 'mileage' then
    if coalesce(new.distance_km, 0) <= 0 then
      raise exception 'A mileage line needs the distance travelled'
        using errcode = '22000';
    end if;

    v_mr := app.resolve_mileage_rate(v_claim.company_id,
              coalesce(new.vehicle_registration, 'private_car'), new.expense_date);
    -- vehicle_registration holds the plate; the type comes from the rate row
    -- chosen by the claimant, defaulting to a private car.
    if v_mr.id is null then
      v_mr := app.resolve_mileage_rate(v_claim.company_id, 'private_car',
                                       new.expense_date);
    end if;
    if v_mr.id is null then
      raise exception 'No mileage rate is configured for %.', new.expense_date
        using errcode = '22000';
    end if;

    if v_mr.threshold_km is not null and new.distance_km > v_mr.threshold_km then
      v_amount := v_mr.threshold_km * v_mr.rate_per_km
                + (new.distance_km - v_mr.threshold_km)
                  * coalesce(v_mr.rate_above_threshold, v_mr.rate_per_km);
    else
      v_amount := new.distance_km * v_mr.rate_per_km;
    end if;

    new.mileage_rate_id := v_mr.id;
    new.currency_code := v_mr.currency_code;
    new.amount_claimed := round(v_amount, 2);
  end if;

  -- Convert to the claim currency so the totals add up.
  if new.currency_code = v_claim.currency_code then
    new.amount_in_claim_currency := new.amount_claimed;
    new.exchange_rate := 1;
  else
    new.amount_in_claim_currency :=
      round(new.amount_claimed * coalesce(new.exchange_rate, 1), 2);
  end if;

  return new;
end;
$$;

create trigger trg_expense_lines_pricing
  before insert or update on public.expense_lines
  for each row execute function app.price_expense_line();

-- ---------------------------------------------------------------------------
-- Duplicate detection — a warning, not a block
-- ---------------------------------------------------------------------------
create or replace function app.flag_duplicate_expense()
returns trigger
language plpgsql
security definer
set search_path = public, app, pg_temp
as $$
declare
  v_employee uuid;
  v_match uuid;
begin
  select employee_id into v_employee
  from public.expense_claims where id = new.claim_id;

  -- The same employee claiming the same amount on the same date, on a
  -- different line. Genuine duplicates happen; so do two identical taxi fares
  -- on one day. The reviewer decides, so this flags rather than refuses.
  select l.id into v_match
  from public.expense_lines l
  join public.expense_claims c on c.id = l.claim_id
  where c.employee_id = v_employee
    and l.id <> new.id
    and l.expense_date = new.expense_date
    and l.amount_claimed = new.amount_claimed
    and l.category_id = new.category_id
    and c.status <> 'cancelled'
  limit 1;

  new.is_duplicate_suspected := v_match is not null;
  new.duplicate_of_line_id := v_match;
  return new;
end;
$$;

create trigger trg_expense_lines_duplicates
  before insert or update on public.expense_lines
  for each row execute function app.flag_duplicate_expense();

-- Keep the claim totals in step with its lines.
create or replace function app.sync_expense_claim_totals()
returns trigger
language plpgsql
security definer
set search_path = public, app, pg_temp
as $$
declare
  v_claim uuid := coalesce(new.claim_id, old.claim_id);
begin
  update public.expense_claims c
     set total_claimed = coalesce((
           select sum(l.amount_in_claim_currency) from public.expense_lines l
           where l.claim_id = v_claim), 0),
         total_approved = coalesce((
           select sum(coalesce(l.amount_approved, 0)) from public.expense_lines l
           where l.claim_id = v_claim), 0)
   where c.id = v_claim
     and c.status not in ('paid');

  update public.expense_claims
     set net_payable = greatest(total_approved - advance_offset, 0)
   where id = v_claim and status not in ('paid');

  return coalesce(new, old);
end;
$$;

create trigger trg_expense_lines_totals
  after insert or update or delete on public.expense_lines
  for each row execute function app.sync_expense_claim_totals();

-- ---------------------------------------------------------------------------
-- Claim decision — the claimant cannot approve their own claim
-- ---------------------------------------------------------------------------
create or replace function public.decide_expense_claim(
  p_claim  uuid,
  p_action text,           -- 'approve' | 'reject' | 'pay'
  p_note   text default null
) returns text
language plpgsql
security definer
set search_path = public, app, pg_temp
as $$
declare
  v_claim public.expense_claims;
  v_new   text;
  v_unreviewed int;
  v_missing_receipt int;
begin
  select * into v_claim from public.expense_claims where id = p_claim;
  if not found then
    raise exception 'Claim not found' using errcode = '22000';
  end if;

  if not app.has_permission_in_company('expenses.approve', v_claim.company_id) then
    raise exception 'Not permitted' using errcode = '42501';
  end if;

  -- Nobody approves money to themselves.
  if exists (select 1 from public.employees e
             where e.id = v_claim.employee_id and e.profile_id = auth.uid()) then
    raise exception 'You cannot approve your own expense claim'
      using errcode = '42501';
  end if;

  if p_action = 'approve' then
    if v_claim.status not in ('submitted','under_review') then
      raise exception 'Only a submitted claim can be approved (this one is %).',
        v_claim.status using errcode = '22000';
    end if;

    select count(*) into v_unreviewed
    from public.expense_lines where claim_id = p_claim and amount_approved is null;
    if v_unreviewed > 0 then
      raise exception '% line(s) have not been reviewed.', v_unreviewed
        using errcode = '22000';
    end if;

    -- A receipt required by the category, above its threshold, must be there.
    select count(*) into v_missing_receipt
    from public.expense_lines l
    join public.expense_categories c on c.id = l.category_id
    where l.claim_id = p_claim
      and l.line_type = 'receipt'
      and c.requires_receipt
      and l.receipt_document_id is null
      and coalesce(l.amount_approved, l.amount_claimed)
          > coalesce(c.receipt_threshold, 0);
    if v_missing_receipt > 0 then
      raise exception '% line(s) require a receipt that has not been attached.',
        v_missing_receipt using errcode = '22000';
    end if;

    v_new := case when (select sum(coalesce(amount_approved, 0))
                        from public.expense_lines where claim_id = p_claim)
                       < v_claim.total_claimed
                  then 'partially_approved' else 'approved' end;

    update public.expense_claims
       set status = v_new, approved_by = auth.uid(), approved_at = now(),
           decision_note = p_note
     where id = p_claim;

  elsif p_action = 'reject' then
    if coalesce(length(trim(p_note)), 0) < 5 then
      raise exception 'A rejection must record a reason' using errcode = '22000';
    end if;
    v_new := 'rejected';
    update public.expense_claims
       set status = v_new, approved_by = auth.uid(), approved_at = now(),
           decision_note = p_note
     where id = p_claim;

  elsif p_action = 'pay' then
    if v_claim.status not in ('approved','partially_approved') then
      raise exception 'Only an approved claim can be paid (this one is %).',
        v_claim.status using errcode = '22000';
    end if;
    v_new := 'paid';
    update public.expense_claims
       set status = v_new, paid_on = current_date, payment_reference = p_note
     where id = p_claim;

  else
    raise exception 'Unknown action %', p_action using errcode = '22000';
  end if;

  perform app.write_audit(
    'expense_' || p_action, 'expense_claim', p_claim, v_claim.company_id,
    jsonb_build_object('status', v_claim.status),
    jsonb_build_object('status', v_new, 'total_claimed', v_claim.total_claimed,
                       'total_approved', v_claim.total_approved),
    p_note);

  return v_new;
end;
$$;

comment on function public.decide_expense_claim(uuid, text, text) is
  'Approves, rejects or pays an expense claim. The claimant cannot approve their own, every line must be reviewed, and required receipts must be attached.';

-- An approved or paid claim's figures are frozen.
create or replace function app.guard_decided_claim()
returns trigger
language plpgsql
security definer
set search_path = public, app, pg_temp
as $$
declare
  v_status text;
begin
  select status into v_status from public.expense_claims
   where id = coalesce(new.claim_id, old.claim_id);

  if v_status in ('approved','partially_approved','paid') then
    raise exception 'This claim has been decided — its lines cannot be changed.'
      using errcode = '42501';
  end if;
  return coalesce(new, old);
end;
$$;

create trigger trg_expense_lines_decided
  before insert or update or delete on public.expense_lines
  for each row execute function app.guard_decided_claim();
