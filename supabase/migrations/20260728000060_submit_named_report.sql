-- =============================================================================
-- Phase 6 / Migration 60: an employee can lodge a named whistleblowing report
-- =============================================================================
--
-- `whistleblowing_reports_write` admits only `whistleblowing.handle`, which is
-- right for handling a report and wrong for lodging one: the people who need
-- to raise a concern are precisely the people who do not hold that permission.
--
-- The anonymous route already had a `security definer` function for this. The
-- named route had none, so the application layer was reaching for a
-- service-role client to do the insert — bypassing row level security from
-- application code, which is exactly the habit that erodes a security model
-- one exception at a time.
--
-- This function closes that gap. It resolves the reporter from the caller's
-- own employee record rather than from the form, so a named report cannot be
-- lodged in somebody else's name.

create or replace function public.submit_named_report(
  p_category text,
  p_summary  text,
  p_detail   text default null,
  p_contact  text default null,
  p_channel  text default 'in_app'
) returns jsonb
language plpgsql
security definer
set search_path = public, app, extensions, pg_temp
as $$
declare
  v_employee uuid;
  v_company  uuid;
  v_id       uuid := gen_random_uuid();
  v_reference text;
begin
  -- The reporter is whoever is calling. Never a value supplied by the caller.
  v_employee := app.current_employee_id();
  if v_employee is null then
    raise exception 'No employee record is linked to your account. You can still report anonymously.'
      using errcode = '22000';
  end if;

  select company_id into v_company from public.employees where id = v_employee;

  if coalesce(length(trim(p_summary)), 0) < 10 then
    raise exception 'Please describe the concern in at least a sentence.'
      using errcode = '22000';
  end if;

  v_reference := 'WB-' || to_char(now(), 'YYYY') || '-' ||
                 upper(substr(encode(extensions.gen_random_bytes(4), 'hex'), 1, 8));

  insert into public.whistleblowing_reports (
    id, company_id, reference, is_anonymous, reporter_employee_id,
    reporter_contact, category, summary, detail, channel, status
  ) values (
    v_id, v_company, v_reference, false, v_employee,
    p_contact, p_category, p_summary, p_detail, p_channel, 'received'
  );

  perform app.write_audit(
    'submit', 'whistleblowing_report', v_id, v_company, null,
    jsonb_build_object('reference', v_reference, 'category', p_category,
                       'anonymous', false),
    'Named report lodged by the reporter');

  return jsonb_build_object('id', v_id, 'reference', v_reference);
end;
$$;

comment on function public.submit_named_report(text, text, text, text, text) is
  'Lets an employee lodge a whistleblowing report in their own name. The reporter is taken from the caller''s employee record, never from the request.';

revoke all on function public.submit_named_report(text, text, text, text, text)
  from public, anon;
grant execute on function public.submit_named_report(text, text, text, text, text)
  to authenticated;

-- An employee can also read back the reports they lodged in their own name.
-- Anonymous reports are unaffected: there is nothing on them to match against.
drop policy if exists whistleblowing_reports_select_own on public.whistleblowing_reports;
create policy whistleblowing_reports_select_own on public.whistleblowing_reports
  for select to authenticated
  using (reporter_employee_id is not null
         and (select app.is_own_employee(reporter_employee_id)));

comment on policy whistleblowing_reports_select_own on public.whistleblowing_reports is
  'A named reporter can follow their own report. Anonymous reports carry no reporter, so this policy never matches one.';
