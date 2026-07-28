-- =============================================================================
-- Phase 5 / Migration 42: make permission grants fail loudly, and grant the
-- new Phase 5 permissions to the roles that actually exist
-- =============================================================================
--
-- Migration 41 granted Phase 5 permissions to role keys 'group_hr' and
-- 'company_hr'. Neither exists — the real keys are 'group_hr_director',
-- 'group_hr_admin', 'company_hr_manager' and so on. Because
-- app.grant_role_permissions is a plain INSERT…SELECT filtered on
-- `r.key = role_key`, an unknown key matches no rows and the call succeeds
-- while granting nothing.
--
-- That silent failure is the real defect: a typo leaves a role with no
-- permissions, nobody notices until someone cannot do their job, and the usual
-- fix under time pressure is to hand out something broader than intended. The
-- function now raises on an unknown role key or an unrecognised permission key.

create or replace function app.grant_role_permissions(role_key text, perm_keys text[])
returns void
language plpgsql
as $$
declare
  v_role uuid;
  v_missing text[];
begin
  select id into v_role from public.roles where key = role_key;
  if v_role is null then
    raise exception 'Unknown role key "%" — no permissions were granted.', role_key
      using errcode = '22000';
  end if;

  select array_agg(k) into v_missing
  from unnest(perm_keys) as k
  where not exists (select 1 from public.permissions p where p.key = k);

  if v_missing is not null then
    raise exception 'Unknown permission key(s): % — no permissions were granted to "%".',
      array_to_string(v_missing, ', '), role_key using errcode = '22000';
  end if;

  insert into public.role_permissions (role_id, permission_id)
  select v_role, p.id
  from public.permissions p
  where p.key = any (perm_keys)
  on conflict do nothing;
end;
$$;

comment on function app.grant_role_permissions(text, text[]) is
  'Grants permissions to a role. Raises on an unknown role key or permission key rather than silently granting nothing.';

-- ---------------------------------------------------------------------------
-- Re-apply the Phase 5 grants against the real role keys
-- ---------------------------------------------------------------------------

-- Group HR leadership: the full talent remit, including approval and calibration.
select app.grant_role_permissions('group_hr_director', array[
  'recruitment.read','recruitment.manage','recruitment.approve','recruitment.export',
  'onboarding.read','onboarding.manage',
  'performance.read','performance.manage','performance.calibrate','performance.export',
  'performance.read_own',
  'training.read','training.manage',
  'succession.read','succession.manage']);

select app.grant_role_permissions('group_hr_admin', array[
  'recruitment.read','recruitment.manage','recruitment.approve',
  'onboarding.read','onboarding.manage',
  'performance.read','performance.manage','performance.calibrate',
  'performance.read_own',
  'training.read','training.manage',
  'succession.read','succession.manage']);

-- Company HR: runs talent day to day, but headcount approval and calibration
-- stay with group HR so that the person requesting is not the person granting.
select app.grant_role_permissions('company_hr_manager', array[
  'recruitment.read','recruitment.manage',
  'onboarding.read','onboarding.manage',
  'performance.read','performance.manage','performance.read_own',
  'training.read','training.manage',
  'succession.read']);

select app.grant_role_permissions('hr_officer', array[
  'onboarding.read','onboarding.manage','performance.read_own','training.read']);

-- Recruitment officer runs the pipeline but cannot approve the headcount or
-- the offer they prepared.
select app.grant_role_permissions('recruitment_officer', array[
  'onboarding.read','performance.read_own']);

select app.grant_role_permissions('training_officer', array[
  'performance.read_own']);

-- Managers develop their people: goals, reviews and development for reports.
select app.grant_role_permissions('line_manager', array[
  'onboarding.read','performance.read_own','training.read']);

select app.grant_role_permissions('department_manager', array[
  'onboarding.read','performance.read_own','training.read']);

select app.grant_role_permissions('supervisor', array[
  'performance.read_own','training.read']);

-- Every employee sees their own goals, reviews and training.
select app.grant_role_permissions('employee', array[
  'performance.read_own','training.read']);

-- Executives see succession and the talent picture, but do not process it.
select app.grant_role_permissions('executive', array[
  'recruitment.read','performance.read','training.read','succession.read']);

-- Auditor reads, and processes nothing.
select app.grant_role_permissions('auditor', array[
  'recruitment.read','onboarding.read','performance.read','training.read',
  'succession.read']);

select app.grant_role_permissions('viewer', array['training.read']);
