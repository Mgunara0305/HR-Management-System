-- =============================================================================
-- Development seed data — FICTIONAL, for local/staging environments only.
-- Never run against production. Default password for every seed user is
-- 'Password!2345' (dev only).
-- =============================================================================

-- ---------------------------------------------------------------------------
-- Auth users (local development). The trigger on auth.users creates profiles.
-- ---------------------------------------------------------------------------
insert into auth.users (
  instance_id, id, aud, role, email, encrypted_password,
  email_confirmed_at, raw_app_meta_data, raw_user_meta_data,
  created_at, updated_at,
  -- empty strings (not NULL) so GoTrue string scans never fail on login
  confirmation_token, recovery_token, email_change, email_change_token_new
)
select
  '00000000-0000-0000-0000-000000000000',
  u.id, 'authenticated', 'authenticated', u.email,
  extensions.crypt('Password!2345', extensions.gen_salt('bf')),
  now(),
  '{"provider":"email","providers":["email"]}'::jsonb,
  jsonb_build_object('full_name', u.full_name),
  now(), now(),
  '', '', '', ''
from (values
  ('11111111-1111-1111-1111-111111111101'::uuid, 'admin@zimgroup.example',    'Sibongile Ncube'),
  ('11111111-1111-1111-1111-111111111102'::uuid, 'grouphr@zimgroup.example',  'Tapiwa Moyo'),
  ('11111111-1111-1111-1111-111111111103'::uuid, 'hr.acacia@zimgroup.example','Rudo Chikafu'),
  ('11111111-1111-1111-1111-111111111104'::uuid, 'payroll@zimgroup.example',  'Blessing Dube'),
  ('11111111-1111-1111-1111-111111111105'::uuid, 'manager@zimgroup.example',  'Farai Gumbo'),
  ('11111111-1111-1111-1111-111111111106'::uuid, 'employee@zimgroup.example', 'Nyasha Banda'),
  ('11111111-1111-1111-1111-111111111107'::uuid, 'itadmin@zimgroup.example',  'Kudzai Mhofu'),
  ('11111111-1111-1111-1111-111111111108'::uuid, 'auditor@zimgroup.example',  'Chipo Marowa')
) as u(id, email, full_name)
on conflict (id) do nothing;

-- Identities are required for email/password sign-in on newer Auth versions.
insert into auth.identities (
  id, user_id, identity_data, provider, provider_id,
  last_sign_in_at, created_at, updated_at
)
select
  gen_random_uuid(), u.id,
  jsonb_build_object('sub', u.id::text, 'email', u.email, 'email_verified', true),
  'email', u.id::text, now(), now(), now()
from auth.users u
where u.email like '%@zimgroup.example'
on conflict (provider_id, provider) do nothing;

-- ---------------------------------------------------------------------------
-- Organisation structure: one group, three companies
-- ---------------------------------------------------------------------------
insert into public.organisations (id, name, legal_name, country_code)
values ('22222222-2222-2222-2222-222222222201',
        'ZimGroup Holdings', 'ZimGroup Holdings (Private) Limited', 'ZW')
on conflict (id) do nothing;

insert into public.companies (id, organisation_id, code, name, legal_name, default_currency_code)
values
  ('22222222-2222-2222-2222-222222222211', '22222222-2222-2222-2222-222222222201',
   'ACACIA', 'Acacia Retail', 'Acacia Retail (Pvt) Ltd', 'USD'),
  ('22222222-2222-2222-2222-222222222212', '22222222-2222-2222-2222-222222222201',
   'BAOBAB', 'Baobab Logistics', 'Baobab Logistics (Pvt) Ltd', 'USD'),
  ('22222222-2222-2222-2222-222222222213', '22222222-2222-2222-2222-222222222201',
   'MOPANI', 'Mopani Foods', 'Mopani Foods (Pvt) Ltd', 'ZWG')
on conflict (id) do nothing;

insert into public.locations (id, company_id, code, name, kind, city)
values
  ('22222222-2222-2222-2222-222222222221', '22222222-2222-2222-2222-222222222211', 'HRE-HQ', 'Harare Head Office', 'office', 'Harare'),
  ('22222222-2222-2222-2222-222222222222', '22222222-2222-2222-2222-222222222211', 'BYO-01', 'Bulawayo Store', 'retail', 'Bulawayo'),
  ('22222222-2222-2222-2222-222222222223', '22222222-2222-2222-2222-222222222212', 'HRE-DEP', 'Harare Depot', 'warehouse', 'Harare'),
  ('22222222-2222-2222-2222-222222222224', '22222222-2222-2222-2222-222222222213', 'MUT-01', 'Mutare Plant', 'worksite', 'Mutare')
on conflict (id) do nothing;

insert into public.branches (id, company_id, location_id, code, name)
values
  ('22222222-2222-2222-2222-222222222231', '22222222-2222-2222-2222-222222222211', '22222222-2222-2222-2222-222222222221', 'HQ',  'Head Office'),
  ('22222222-2222-2222-2222-222222222232', '22222222-2222-2222-2222-222222222211', '22222222-2222-2222-2222-222222222222', 'BYO', 'Bulawayo Branch'),
  ('22222222-2222-2222-2222-222222222233', '22222222-2222-2222-2222-222222222212', '22222222-2222-2222-2222-222222222223', 'DEP', 'Harare Depot'),
  ('22222222-2222-2222-2222-222222222234', '22222222-2222-2222-2222-222222222213', '22222222-2222-2222-2222-222222222224', 'MUT', 'Mutare Plant')
on conflict (id) do nothing;

insert into public.divisions (id, company_id, code, name)
values
  ('22222222-2222-2222-2222-222222222241', '22222222-2222-2222-2222-222222222211', 'OPS', 'Operations'),
  ('22222222-2222-2222-2222-222222222242', '22222222-2222-2222-2222-222222222211', 'SUP', 'Support Services')
on conflict (id) do nothing;

insert into public.departments (id, company_id, branch_id, division_id, code, name)
values
  ('22222222-2222-2222-2222-222222222251', '22222222-2222-2222-2222-222222222211', '22222222-2222-2222-2222-222222222231', '22222222-2222-2222-2222-222222222242', 'HR',  'Human Resources'),
  ('22222222-2222-2222-2222-222222222252', '22222222-2222-2222-2222-222222222211', '22222222-2222-2222-2222-222222222231', '22222222-2222-2222-2222-222222222242', 'FIN', 'Finance'),
  ('22222222-2222-2222-2222-222222222253', '22222222-2222-2222-2222-222222222211', '22222222-2222-2222-2222-222222222232', '22222222-2222-2222-2222-222222222241', 'RET', 'Retail Operations'),
  ('22222222-2222-2222-2222-222222222254', '22222222-2222-2222-2222-222222222212', '22222222-2222-2222-2222-222222222233', null, 'LOG', 'Logistics'),
  ('22222222-2222-2222-2222-222222222255', '22222222-2222-2222-2222-222222222213', '22222222-2222-2222-2222-222222222234', null, 'PRD', 'Production')
on conflict (id) do nothing;

insert into public.teams (id, company_id, department_id, code, name)
values
  ('22222222-2222-2222-2222-222222222261', '22222222-2222-2222-2222-222222222211', '22222222-2222-2222-2222-222222222253', 'TILL', 'Till Operations'),
  ('22222222-2222-2222-2222-222222222262', '22222222-2222-2222-2222-222222222212', '22222222-2222-2222-2222-222222222254', 'FLEET', 'Fleet Team')
on conflict (id) do nothing;

insert into public.cost_centres (id, company_id, code, name)
values
  ('22222222-2222-2222-2222-222222222271', '22222222-2222-2222-2222-222222222211', 'CC-100', 'Retail Harare'),
  ('22222222-2222-2222-2222-222222222272', '22222222-2222-2222-2222-222222222211', 'CC-200', 'Head Office Shared'),
  ('22222222-2222-2222-2222-222222222273', '22222222-2222-2222-2222-222222222212', 'CC-300', 'Fleet')
on conflict (id) do nothing;

insert into public.job_families (id, company_id, code, name)
values
  ('22222222-2222-2222-2222-222222222281', '22222222-2222-2222-2222-222222222211', 'CORP', 'Corporate Services'),
  ('22222222-2222-2222-2222-222222222282', '22222222-2222-2222-2222-222222222211', 'RETL', 'Retail')
on conflict (id) do nothing;

insert into public.job_grades (id, company_id, code, name, level_rank, min_salary, max_salary, currency_code)
values
  ('22222222-2222-2222-2222-222222222291', '22222222-2222-2222-2222-222222222211', 'G1', 'Grade 1 — Entry', 1, 350, 600, 'USD'),
  ('22222222-2222-2222-2222-222222222292', '22222222-2222-2222-2222-222222222211', 'G3', 'Grade 3 — Officer', 3, 700, 1200, 'USD'),
  ('22222222-2222-2222-2222-222222222293', '22222222-2222-2222-2222-222222222211', 'G5', 'Grade 5 — Manager', 5, 1500, 2600, 'USD')
on conflict (id) do nothing;

insert into public.positions (id, company_id, department_id, job_family_id, job_grade_id, code, title)
values
  ('22222222-2222-2222-2222-2222222222a1', '22222222-2222-2222-2222-222222222211', '22222222-2222-2222-2222-222222222251', '22222222-2222-2222-2222-222222222281', '22222222-2222-2222-2222-222222222293', 'POS-HRM', 'HR Manager'),
  ('22222222-2222-2222-2222-2222222222a2', '22222222-2222-2222-2222-222222222211', '22222222-2222-2222-2222-222222222251', '22222222-2222-2222-2222-222222222281', '22222222-2222-2222-2222-222222222292', 'POS-HRO', 'HR Officer'),
  ('22222222-2222-2222-2222-2222222222a3', '22222222-2222-2222-2222-222222222211', '22222222-2222-2222-2222-222222222253', '22222222-2222-2222-2222-222222222282', '22222222-2222-2222-2222-222222222291', 'POS-CSH', 'Cashier')
on conflict (id) do nothing;

insert into public.position_headcount (position_id, effective_from, approved_count, planned_count)
values
  ('22222222-2222-2222-2222-2222222222a1', date_trunc('year', now())::date, 1, 0),
  ('22222222-2222-2222-2222-2222222222a2', date_trunc('year', now())::date, 2, 1),
  ('22222222-2222-2222-2222-2222222222a3', date_trunc('year', now())::date, 12, 2)
on conflict do nothing;

-- Default working calendar (Mon–Fri) for Acacia Retail.
insert into public.working_calendars (id, company_id, code, name, is_default)
values ('22222222-2222-2222-2222-2222222222b1',
        '22222222-2222-2222-2222-222222222211', 'STD', 'Standard Mon–Fri', true)
on conflict (id) do nothing;

insert into public.calendar_working_days (calendar_id, weekday, is_working, day_fraction)
select '22222222-2222-2222-2222-2222222222b1', d, d between 1 and 5, case when d between 1 and 5 then 1.0 else 0 end
from generate_series(0, 6) as d
on conflict (calendar_id, weekday) do nothing;

-- Sample public holidays (SEED DATA ONLY — administrators maintain the real
-- calendar in the application; nothing is hardcoded in application logic).
insert into public.public_holidays (organisation_id, company_id, holiday_date, name, is_recurring_annual, source)
values
  ('22222222-2222-2222-2222-222222222201', '22222222-2222-2222-2222-222222222211', make_date(extract(year from now())::int, 1, 1),  'New Year''s Day', true,  'seed'),
  ('22222222-2222-2222-2222-222222222201', '22222222-2222-2222-2222-222222222211', make_date(extract(year from now())::int, 4, 18), 'Independence Day', true, 'seed'),
  ('22222222-2222-2222-2222-222222222201', '22222222-2222-2222-2222-222222222211', make_date(extract(year from now())::int, 5, 1),  'Workers'' Day', true,   'seed'),
  ('22222222-2222-2222-2222-222222222201', '22222222-2222-2222-2222-222222222211', make_date(extract(year from now())::int, 12, 25),'Christmas Day', true,   'seed')
on conflict do nothing;

-- ---------------------------------------------------------------------------
-- Role assignments and scopes
-- ---------------------------------------------------------------------------
insert into public.user_roles (user_id, role_id, company_id)
select u.user_id, r.id, u.company_id
from (values
  -- Super admin: group-wide
  ('11111111-1111-1111-1111-111111111101'::uuid, 'super_admin',        null::uuid),
  -- Group HR admin: group-wide
  ('11111111-1111-1111-1111-111111111102'::uuid, 'group_hr_admin',     null::uuid),
  -- Company HR manager bound to Acacia Retail
  ('11111111-1111-1111-1111-111111111103'::uuid, 'company_hr_manager', '22222222-2222-2222-2222-222222222211'::uuid),
  -- Payroll manager bound to Acacia Retail
  ('11111111-1111-1111-1111-111111111104'::uuid, 'payroll_manager',    '22222222-2222-2222-2222-222222222211'::uuid),
  -- Line manager bound to Acacia Retail
  ('11111111-1111-1111-1111-111111111105'::uuid, 'line_manager',       '22222222-2222-2222-2222-222222222211'::uuid),
  -- Employee bound to Acacia Retail
  ('11111111-1111-1111-1111-111111111106'::uuid, 'employee',           '22222222-2222-2222-2222-222222222211'::uuid),
  -- IT admin: group-wide user administration
  ('11111111-1111-1111-1111-111111111107'::uuid, 'it_admin',           null::uuid),
  -- Auditor: group-wide read-only audit
  ('11111111-1111-1111-1111-111111111108'::uuid, 'auditor',            null::uuid)
) as u(user_id, role_key, company_id)
join public.roles r on r.key = u.role_key
on conflict do nothing;

-- Company scopes for group-wide users without organisation.group_access.
insert into public.user_company_scopes (user_id, company_id)
select u.user_id, c.company_id
from (values
  -- Group HR admin has group_access permission; scopes for clarity anyway
  ('11111111-1111-1111-1111-111111111102'::uuid),
  ('11111111-1111-1111-1111-111111111107'::uuid),
  ('11111111-1111-1111-1111-111111111108'::uuid)
) as u(user_id)
cross join (values
  ('22222222-2222-2222-2222-222222222211'::uuid),
  ('22222222-2222-2222-2222-222222222212'::uuid),
  ('22222222-2222-2222-2222-222222222213'::uuid)
) as c(company_id)
on conflict do nothing;

-- ---------------------------------------------------------------------------
-- Group settings and a welcome notification
-- ---------------------------------------------------------------------------
insert into public.system_settings (company_id, category, key, value, effective_from)
values
  (null, 'general', 'date_format',   '"DD/MM/YYYY"'::jsonb, date '2020-01-01'),
  (null, 'general', 'timezone',      '"Africa/Harare"'::jsonb, date '2020-01-01'),
  (null, 'general', 'base_currency', '"USD"'::jsonb, date '2020-01-01'),
  (null, 'leave',   'annual_accrual_days_per_month', '2.5'::jsonb, date '2020-01-01'),
  (null, 'leave',   'leave_year_start_month',        '1'::jsonb,   date '2020-01-01')
on conflict do nothing;

insert into public.notifications (user_id, type, title, body, priority, logical_key)
select p.id, 'system.welcome', 'Welcome to IHRMS',
       'Your account is active. Use the sidebar to explore the modules available to your role.',
       'normal', 'system.welcome:v1'
from public.profiles p
where p.email like '%@zimgroup.example'
on conflict do nothing;
