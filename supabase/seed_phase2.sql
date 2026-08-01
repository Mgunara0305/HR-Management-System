-- =============================================================================
-- Phase 2 development seed — FICTIONAL. Idempotent: key rows use fixed ids
-- with ON CONFLICT guards; bulk generation only runs when absent.
-- =============================================================================

-- Employee-number sequences (seeded numbers start after these)
insert into public.numbering_sequences (company_id, entity, prefix, padding, next_value)
values
  ('22222222-2222-2222-2222-222222222211', 'employee', 'ACA-', 4, 100),
  ('22222222-2222-2222-2222-222222222212', 'employee', 'BAO-', 4, 100),
  ('22222222-2222-2222-2222-222222222213', 'employee', 'MOP-', 4, 100)
on conflict (company_id, entity) do nothing;

-- ---------------------------------------------------------------------------
-- Named key employees (fixed ids; some linked to seed login accounts)
-- ---------------------------------------------------------------------------
insert into public.employees (
  id, company_id, employee_number, profile_id, record_status,
  title, first_name, surname, gender, date_of_birth, nationality, marital_status,
  personal_email, work_email, phone,
  employee_category, employment_type, employment_status,
  original_hire_date, current_start_date, notice_period_days,
  standard_weekly_hours
) values
  ('33333333-3333-3333-3333-000000000001', '22222222-2222-2222-2222-222222222211',
   'ACA-0001', null, 'active', 'Mr', 'Tendai', 'Mukanya', 'male', '1975-03-12', 'Zimbabwean',
   'married', 'tendai.mukanya@example.com', 'tendai.mukanya@zimgroup.example', '+263 77 000 0001',
   'management', 'permanent', 'active', '2015-01-05', '2015-01-05', 90, 40),
  ('33333333-3333-3333-3333-000000000002', '22222222-2222-2222-2222-222222222211',
   'ACA-0002', '11111111-1111-1111-1111-111111111103', 'active', 'Ms', 'Rudo', 'Chikafu',
   'female', '1983-07-21', 'Zimbabwean', 'single',
   'rudo.chikafu@example.com', 'hr.acacia@zimgroup.example', '+263 77 000 0002',
   'management', 'permanent', 'active', '2018-04-16', '2018-04-16', 60, 40),
  ('33333333-3333-3333-3333-000000000003', '22222222-2222-2222-2222-222222222211',
   'ACA-0003', '11111111-1111-1111-1111-111111111105', 'active', 'Mr', 'Farai', 'Gumbo',
   'male', '1985-11-02', 'Zimbabwean', 'married',
   'farai.gumbo@example.com', 'manager@zimgroup.example', '+263 77 000 0003',
   'management', 'permanent', 'active', '2019-09-01', '2019-09-01', 60, 40),
  ('33333333-3333-3333-3333-000000000004', '22222222-2222-2222-2222-222222222211',
   'ACA-0004', '11111111-1111-1111-1111-111111111106', 'active', 'Ms', 'Nyasha', 'Banda',
   'female', '1996-02-14', 'Zimbabwean', 'single',
   'nyasha.banda@example.com', 'employee@zimgroup.example', '+263 77 000 0004',
   'general', 'permanent', 'active', '2022-06-01', '2022-06-01', 30, 40),
  ('33333333-3333-3333-3333-000000000005', '22222222-2222-2222-2222-222222222212',
   'BAO-0001', null, 'active', 'Mrs', 'Sekai', 'Mutasa', 'female', '1978-05-30', 'Zimbabwean',
   'married', 'sekai.mutasa@example.com', 'sekai.mutasa@zimgroup.example', '+263 77 000 0005',
   'management', 'permanent', 'active', '2016-02-01', '2016-02-01', 90, 40),
  ('33333333-3333-3333-3333-000000000006', '22222222-2222-2222-2222-222222222213',
   'MOP-0001', null, 'active', 'Mr', 'Munyaradzi', 'Shoko', 'male', '1980-09-09', 'Zimbabwean',
   'married', 'munya.shoko@example.com', 'munya.shoko@zimgroup.example', '+263 77 000 0006',
   'management', 'permanent', 'active', '2017-07-10', '2017-07-10', 90, 45),
  ('33333333-3333-3333-3333-000000000007', '22222222-2222-2222-2222-222222222211',
   'ACA-0005', '11111111-1111-1111-1111-111111111104', 'active', 'Mr', 'Blessing', 'Dube',
   'male', '1988-12-25', 'Zimbabwean', 'married',
   'blessing.dube@example.com', 'payroll@zimgroup.example', '+263 77 000 0007',
   'professional', 'permanent', 'active', '2020-03-02', '2020-03-02', 60, 40)
on conflict (id) do nothing;

-- Current assignments for key employees (managers wired to the MD/managers)
insert into public.employee_assignments (
  id, employee_id, company_id, branch_id, department_id, job_grade_id,
  position_id, job_title, manager_employee_id, assignment_type, effective_from, created_at
) values
  ('44444444-4444-4444-4444-000000000001', '33333333-3333-3333-3333-000000000001',
   '22222222-2222-2222-2222-222222222211', '22222222-2222-2222-2222-222222222231',
   '22222222-2222-2222-2222-222222222252', '22222222-2222-2222-2222-222222222293',
   null, 'Managing Director', null, 'primary', '2015-01-05', now()),
  ('44444444-4444-4444-4444-000000000002', '33333333-3333-3333-3333-000000000002',
   '22222222-2222-2222-2222-222222222211', '22222222-2222-2222-2222-222222222231',
   '22222222-2222-2222-2222-222222222251', '22222222-2222-2222-2222-222222222293',
   '22222222-2222-2222-2222-2222222222a1', 'HR Manager',
   '33333333-3333-3333-3333-000000000001', 'primary', '2018-04-16', now()),
  ('44444444-4444-4444-4444-000000000003', '33333333-3333-3333-3333-000000000003',
   '22222222-2222-2222-2222-222222222211', '22222222-2222-2222-2222-222222222232',
   '22222222-2222-2222-2222-222222222253', '22222222-2222-2222-2222-222222222293',
   null, 'Retail Operations Manager',
   '33333333-3333-3333-3333-000000000001', 'primary', '2019-09-01', now()),
  ('44444444-4444-4444-4444-000000000004', '33333333-3333-3333-3333-000000000004',
   '22222222-2222-2222-2222-222222222211', '22222222-2222-2222-2222-222222222232',
   '22222222-2222-2222-2222-222222222253', '22222222-2222-2222-2222-222222222291',
   '22222222-2222-2222-2222-2222222222a3', 'Cashier',
   '33333333-3333-3333-3333-000000000003', 'primary', '2022-06-01', now()),
  ('44444444-4444-4444-4444-000000000005', '33333333-3333-3333-3333-000000000005',
   '22222222-2222-2222-2222-222222222212', '22222222-2222-2222-2222-222222222233',
   '22222222-2222-2222-2222-222222222254', null,
   null, 'General Manager', null, 'primary', '2016-02-01', now()),
  ('44444444-4444-4444-4444-000000000006', '33333333-3333-3333-3333-000000000006',
   '22222222-2222-2222-2222-222222222213', '22222222-2222-2222-2222-222222222234',
   '22222222-2222-2222-2222-222222222255', null,
   null, 'Plant Manager', null, 'primary', '2017-07-10', now()),
  ('44444444-4444-4444-4444-000000000007', '33333333-3333-3333-3333-000000000007',
   '22222222-2222-2222-2222-222222222211', '22222222-2222-2222-2222-222222222231',
   '22222222-2222-2222-2222-222222222252', '22222222-2222-2222-2222-222222222292',
   null, 'Payroll Officer',
   '33333333-3333-3333-3333-000000000001', 'primary', '2020-03-02', now())
on conflict (id) do nothing;

-- Contracts for key employees
insert into public.employee_contracts (
  employee_id, company_id, contract_type, start_date, notice_period_days, status
)
select e.id, e.company_id, e.employment_type, e.original_hire_date,
       coalesce(e.notice_period_days, 30), 'active'
from public.employees e
where e.id::text like '33333333-3333-3333-3333-%'
  and not exists (select 1 from public.employee_contracts c
                  where c.employee_id = e.id)
;

-- Hire history for key employees
insert into public.employee_history (
  employee_id, company_id, change_type, new_values, effective_date, reason
)
select e.id, e.company_id, 'hired',
       jsonb_build_object('employee_number', e.employee_number),
       e.original_hire_date, 'Development seed'
from public.employees e
where e.id::text like '33333333-3333-3333-3333-%'
  and not exists (select 1 from public.employee_history h
                  where h.employee_id = e.id and h.change_type = 'hired');

-- ---------------------------------------------------------------------------
-- Bulk employees (45) — only when not already generated
-- ---------------------------------------------------------------------------
do $$
declare
  first_names text[] := array[
    'Tatenda','Chiedza','Kudakwashe','Rutendo','Tinashe','Vimbai','Simba','Nomsa',
    'Tafadzwa','Chipo','Takudzwa','Ropafadzo','Anesu','Shamiso','Munashe','Yeukai',
    'Tanaka','Fadzai','Panashe','Ruvarashe','Tapiwa','Nyarai','Kundai','Sibusisiwe',
    'Prosper','Memory','Gift','Precious','Learnmore','Tsitsi','Brighton','Fungai',
    'Wellington','Netsai','Admire','Sithabile','Clever','Rumbidzai','Innocent',
    'Patience','Courage','Melody','Freedom','Charity','Knowledge'];
  surnames text[] := array[
    'Moyo','Ncube','Sibanda','Dube','Ndlovu','Mpofu','Nyoni','Mlotshwa','Khumalo',
    'Chirwa','Mutepfa','Gwede','Marufu','Chigumba','Hove','Mabika','Zhou','Shumba',
    'Nkomo','Mahlangu','Gumede','Masuku','Chikore','Mandaza','Mudzuri','Chibanda',
    'Makoni','Rusike','Chidzambwa','Musonza','Karimanzira','Matema','Chingoka',
    'Mubaiwa','Gonese','Machingura','Sithole','Mararike','Bhebhe','Moyana',
    'Chiweshe','Madzimure','Mangwende','Chatunga','Ruwodo'];
  v_company uuid;
  v_branch uuid;
  v_dept uuid;
  v_mgr uuid;
  v_num text;
  v_emp uuid;
  v_type text;
  v_status text;
  v_hire date;
  v_end date;
  i int;
begin
  if (select count(*) from public.employees) >= 20 then
    return; -- already generated
  end if;

  for i in 1..45 loop
    -- 27 more to Acacia, 10 to Baobab, 8 to Mopani
    if i <= 27 then
      v_company := '22222222-2222-2222-2222-222222222211';
      v_branch  := case when i % 2 = 0 then '22222222-2222-2222-2222-222222222231'
                        else '22222222-2222-2222-2222-222222222232' end;
      v_dept    := case i % 3
                     when 0 then '22222222-2222-2222-2222-222222222251'
                     when 1 then '22222222-2222-2222-2222-222222222253'
                     else '22222222-2222-2222-2222-222222222252' end;
      v_mgr     := case i % 3
                     when 1 then '33333333-3333-3333-3333-000000000003' -- retail → Farai
                     when 0 then '33333333-3333-3333-3333-000000000002' -- HR → Rudo
                     else '33333333-3333-3333-3333-000000000001' end;   -- finance → MD
      v_num := 'ACA-' || lpad((5 + i)::text, 4, '0');
    elsif i <= 37 then
      v_company := '22222222-2222-2222-2222-222222222212';
      v_branch  := '22222222-2222-2222-2222-222222222233';
      v_dept    := '22222222-2222-2222-2222-222222222254';
      v_mgr     := '33333333-3333-3333-3333-000000000005';
      v_num := 'BAO-' || lpad((1 + i - 27)::text, 4, '0');
    else
      v_company := '22222222-2222-2222-2222-222222222213';
      v_branch  := '22222222-2222-2222-2222-222222222234';
      v_dept    := '22222222-2222-2222-2222-222222222255';
      v_mgr     := '33333333-3333-3333-3333-000000000006';
      v_num := 'MOP-' || lpad((1 + i - 37)::text, 4, '0');
    end if;

    v_type := (array['permanent','permanent','permanent','fixed_term','contract','temporary'])[1 + i % 6];
    v_status := case
      when i = 44 then 'suspended'
      when i = 45 then 'terminated'
      when i % 15 = 0 then 'probation'
      when i % 21 = 0 then 'on_leave'
      else 'active' end;
    v_hire := date '2016-01-01' + (i * 73);
    v_end := case when v_type in ('fixed_term','contract')
                  then current_date + ((i % 5) * 30 + 15) end;

    insert into public.employees (
      company_id, employee_number, record_status, first_name, surname,
      gender, date_of_birth, nationality, marital_status,
      personal_email, phone, employee_category, employment_type,
      employment_status, original_hire_date, current_start_date,
      notice_period_days, standard_weekly_hours, remote_work_eligible
    ) values (
      v_company, v_num, case when v_status = 'terminated' then 'archived' else 'active' end,
      first_names[i], surnames[i],
      case when i % 2 = 0 then 'female' else 'male' end,
      date '1970-01-01' + (i * 231 + 3650),
      'Zimbabwean',
      (array['single','married','married','divorced','single'])[1 + i % 5],
      lower(first_names[i] || '.' || surnames[i]) || '@example.com',
      '+263 77 ' || lpad((100000 + i * 137)::text, 6, '0'),
      (array['general','professional','technical','management'])[1 + i % 4],
      v_type, v_status, v_hire, v_hire,
      30, 40, i % 7 = 0
    )
    returning id into v_emp;

    insert into public.employee_assignments (
      employee_id, company_id, branch_id, department_id, job_title,
      manager_employee_id, assignment_type, effective_from
    ) values (
      v_emp, v_company, v_branch, v_dept,
      (array['Sales Assistant','Accounts Clerk','HR Assistant','Driver','Storekeeper',
             'Supervisor','Technician','Machine Operator','Administrator','Buyer'])[1 + i % 10],
      case when v_status = 'terminated' then null else v_mgr end,
      'primary', v_hire
    );

    insert into public.employee_contracts (
      employee_id, company_id, contract_type, start_date, end_date,
      notice_period_days, status,
      probation_start, probation_end
    ) values (
      v_emp, v_company, v_type, v_hire, v_end, 30,
      case when v_status = 'terminated' then 'terminated' else 'active' end,
      case when v_status = 'probation' then current_date - 45 end,
      case when v_status = 'probation' then current_date + 45 end
    );

    insert into public.employee_history (
      employee_id, company_id, change_type, new_values, effective_date, reason
    ) values (
      v_emp, v_company, 'hired',
      jsonb_build_object('employee_number', v_num), v_hire, 'Development seed'
    );

    if v_status = 'terminated' then
      insert into public.employee_history (
        employee_id, company_id, change_type, previous_values, new_values,
        effective_date, reason
      ) values (
        v_emp, v_company, 'termination',
        '{"employment_status":"active"}', '{"employment_status":"terminated"}',
        current_date - 30, 'Development seed — resignation'
      );
    end if;
  end loop;
end
$$;

-- ---------------------------------------------------------------------------
-- Identity, addresses, contacts, family, talent for the linked employees
-- ---------------------------------------------------------------------------
insert into public.employee_identity_details (employee_id, national_id, driving_licence_number, driving_licence_classes, driving_licence_expiry)
values
  ('33333333-3333-3333-3333-000000000003', '63-123456A70', 'DL-448821', '2,4', current_date + 200),
  ('33333333-3333-3333-3333-000000000004', '63-654321B70', null, null, null)
on conflict (employee_id) do nothing;

insert into public.employee_addresses (employee_id, kind, line1, city, province)
select v.employee_id::uuid, 'residential', v.line1, v.city, v.province
from (values
  ('33333333-3333-3333-3333-000000000003', '12 Baines Avenue', 'Harare', 'Harare'),
  ('33333333-3333-3333-3333-000000000004', '45 Josiah Tongogara St', 'Bulawayo', 'Bulawayo')
) as v(employee_id, line1, city, province)
where not exists (select 1 from public.employee_addresses a
                  where a.employee_id = v.employee_id::uuid and a.kind = 'residential');

insert into public.emergency_contacts (employee_id, full_name, relationship, phone, is_next_of_kin)
select v.employee_id::uuid, v.full_name, v.relationship, v.phone, true
from (values
  ('33333333-3333-3333-3333-000000000003', 'Chenai Gumbo', 'Spouse', '+263 77 111 2222'),
  ('33333333-3333-3333-3333-000000000004', 'Tarisai Banda', 'Mother', '+263 77 333 4444')
) as v(employee_id, full_name, relationship, phone)
where not exists (select 1 from public.emergency_contacts c
                  where c.employee_id = v.employee_id::uuid);

insert into public.dependants (employee_id, full_name, relationship, date_of_birth, is_medical_aid_dependant)
select '33333333-3333-3333-3333-000000000003', v.n, v.r, v.d::date, true
from (values ('Chenai Gumbo','spouse','1987-04-04'), ('Tadiwa Gumbo','child','2015-08-19'))
  as v(n, r, d)
where not exists (select 1 from public.dependants d2
                  where d2.employee_id = '33333333-3333-3333-3333-000000000003');

insert into public.skills (name, category) values
  ('Customer service','Retail'), ('Cash handling','Retail'), ('Stock control','Retail'),
  ('Payroll processing','Finance'), ('Bookkeeping','Finance'), ('Recruitment','HR'),
  ('Forklift operation','Logistics'), ('Fleet scheduling','Logistics'),
  ('Food safety','Production'), ('Machine maintenance','Production')
-- Matches the index that actually exists. `skills` is company-scoped with a
-- case-insensitive name, so the unique index is
--   (coalesce(company_id, '000…'::uuid), lower(name))
-- and `on conflict (name)` has nothing to infer from — it fails with 42P10 on
-- any database carrying the current schema. This seed was written against the
-- earlier `skills` shape and migration 40 replaced it; development only
-- accepted it because its rows predate that change and the seed has not been
-- re-run since. A fresh environment hit it immediately.
on conflict (coalesce(company_id, '00000000-0000-0000-0000-000000000000'::uuid),
             lower(name)) do nothing;

-- `proficiency` became `current_level` when migration 40 replaced these
-- tables, along with the assessment columns. Same stale-seed cause as the
-- skills conflict target above.
insert into public.employee_skills (employee_id, skill_id, current_level, years_experience)
select '33333333-3333-3333-3333-000000000004', s.id, 4, 2.5
from public.skills s where s.name in ('Customer service','Cash handling')
on conflict do nothing;

insert into public.employee_qualifications (employee_id, qualification_type, name, institution, year_obtained)
select v.e::uuid, v.t, v.n, v.i, v.y
from (values
  ('33333333-3333-3333-3333-000000000002', 'degree', 'BSc Human Resource Management', 'University of Zimbabwe', 2006),
  ('33333333-3333-3333-3333-000000000003', 'diploma', 'Diploma in Retail Management', 'Harare Polytechnic', 2008),
  ('33333333-3333-3333-3333-000000000004', 'school', 'A Levels', 'Girls College Bulawayo', 2014)
) as v(e, t, n, i, y)
where not exists (select 1 from public.employee_qualifications q
                  where q.employee_id = v.e::uuid and q.name = v.n);

insert into public.employee_languages (employee_id, language, spoken_level, written_level)
values
  ('33333333-3333-3333-3333-000000000004', 'English', 'fluent', 'fluent'),
  ('33333333-3333-3333-3333-000000000004', 'Ndebele', 'native', 'fluent'),
  ('33333333-3333-3333-3333-000000000003', 'Shona', 'native', 'fluent')
on conflict (employee_id, language) do nothing;

-- Group-level required documents
insert into public.required_document_rules (company_id, category_id, employment_type, is_mandatory, grace_days)
select null, c.id, null, true, 30
from public.document_categories c
where c.key in ('national_id','cv','employment_contract')
on conflict do nothing;
