-- =============================================================================
-- Phase 5 / Migration 45: correct the permission key used by candidate
-- conversion
-- =============================================================================
--
-- `convert_candidate_to_employee` checked `employees.create`. No such key
-- exists — the catalogue uses `employees.manage` for creating and editing
-- employee records. `app.has_permission_in_company` returns false for an
-- unrecognised key rather than raising, so the function failed closed: nobody
-- at all could convert a candidate, including a super administrator.
--
-- Failing closed is the right default, but a permanently dead code path is
-- still a defect, and a typo that silently disables a feature is easy to ship.
-- pgTAP suite 15 now asserts that every permission key referenced inside a
-- database function exists in the catalogue, so the next typo fails a test
-- rather than reaching production.

create or replace function public.convert_candidate_to_employee(
  p_application uuid
) returns uuid
language plpgsql
security definer
set search_path = public, app, pg_temp
as $$
declare
  v_app   public.applications;
  v_cand  public.candidates;
  v_offer public.job_offers;
  v_employee uuid := gen_random_uuid();   -- ADR-011: never INSERT…RETURNING here
begin
  select * into v_app from public.applications where id = p_application;
  if not found then
    raise exception 'Application not found' using errcode = '22000';
  end if;

  if not app.has_permission_in_company('employees.manage', v_app.company_id) then
    raise exception 'Not permitted' using errcode = '42501';
  end if;

  if v_app.converted_employee_id is not null then
    raise exception 'This application has already been converted to employee %.',
      v_app.converted_employee_id using errcode = '22000';
  end if;

  select * into v_offer from public.job_offers
   where application_id = p_application and status = 'accepted'
   order by version desc limit 1;
  if not found then
    raise exception 'Only a candidate with an accepted offer can be converted'
      using errcode = '22000';
  end if;

  select * into v_cand from public.candidates where id = v_app.candidate_id;

  insert into public.employees (
    id, company_id, record_status, first_name, surname, gender, date_of_birth,
    nationality, personal_email, phone, employment_type, employment_status,
    original_hire_date, current_start_date, created_by
  ) values (
    v_employee, v_app.company_id, 'draft', v_cand.first_name, v_cand.surname,
    coalesce(v_cand.gender, 'unspecified'), v_cand.date_of_birth,
    v_cand.nationality, v_cand.email, v_cand.phone,
    v_offer.employment_type, 'probation',
    v_offer.proposed_start_date, v_offer.proposed_start_date, auth.uid()
  );

  update public.applications
     set status = 'hired', converted_employee_id = v_employee
   where id = p_application;

  update public.vacancies
     set filled_count = filled_count + 1,
         status = case when filled_count + 1 >= headcount then 'filled' else status end
   where id = v_app.vacancy_id;

  update public.candidates
     set employee_id = v_employee, is_internal = true
   where id = v_cand.id;

  perform app.write_audit(
    'convert', 'application', p_application, v_app.company_id, null,
    jsonb_build_object('employee_id', v_employee, 'vacancy_id', v_app.vacancy_id),
    'Candidate converted to employee record');

  return v_employee;
end;
$$;

comment on function public.convert_candidate_to_employee(uuid) is
  'Creates a draft employee record from an accepted offer, links the records, and fills the vacancy. Requires employees.manage.';

revoke all on function public.convert_candidate_to_employee(uuid) from public, anon;
grant execute on function public.convert_candidate_to_employee(uuid) to authenticated;
