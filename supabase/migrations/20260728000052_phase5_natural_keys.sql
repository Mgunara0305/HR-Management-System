-- =============================================================================
-- Phase 5 / Migration 52: natural keys for the configuration tables
-- =============================================================================
--
-- Several Phase 5 tables had no uniqueness beyond their surrogate key, so the
-- same fact could be recorded twice: a skill required twice for one position,
-- a competency framework assigned twice to one company, the same background
-- check logged twice against one application.
--
-- Found by re-running the development seed, whose `on conflict do nothing`
-- clauses silently did nothing without a constraint to conflict on. That made
-- `analyse_skill_gaps` return each requirement twice and broke callers that
-- reasonably expect one row per skill. The same would happen in production the
-- second time anyone saved a configuration screen.
--
-- Existing duplicates are removed first, keeping the earliest row.

-- ---------------------------------------------------------------------------
-- Role skill requirements: one requirement per skill per scope
-- ---------------------------------------------------------------------------
delete from public.role_skill_requirements a
using public.role_skill_requirements b
where a.ctid > b.ctid
  and a.skill_id = b.skill_id
  and a.position_id is not distinct from b.position_id
  and a.grade_id is not distinct from b.grade_id
  and a.department_id is not distinct from b.department_id
  and a.company_id is not distinct from b.company_id;

create unique index if not exists uq_role_skill_requirements_scope
  on public.role_skill_requirements (
    skill_id,
    coalesce(position_id, '00000000-0000-0000-0000-000000000000'::uuid),
    coalesce(grade_id, '00000000-0000-0000-0000-000000000000'::uuid),
    coalesce(department_id, '00000000-0000-0000-0000-000000000000'::uuid));

-- ---------------------------------------------------------------------------
-- Competency assignments: one framework per scope
-- ---------------------------------------------------------------------------
delete from public.competency_assignments a
using public.competency_assignments b
where a.ctid > b.ctid
  and a.framework_id = b.framework_id
  and a.company_id is not distinct from b.company_id
  and a.grade_id is not distinct from b.grade_id
  and a.position_id is not distinct from b.position_id
  and a.department_id is not distinct from b.department_id;

create unique index if not exists uq_competency_assignments_scope
  on public.competency_assignments (
    framework_id,
    coalesce(company_id, '00000000-0000-0000-0000-000000000000'::uuid),
    coalesce(grade_id, '00000000-0000-0000-0000-000000000000'::uuid),
    coalesce(position_id, '00000000-0000-0000-0000-000000000000'::uuid),
    coalesce(department_id, '00000000-0000-0000-0000-000000000000'::uuid));

-- ---------------------------------------------------------------------------
-- Job postings: one advert per channel per vacancy
-- ---------------------------------------------------------------------------
delete from public.job_postings a
using public.job_postings b
where a.ctid > b.ctid
  and a.vacancy_id = b.vacancy_id
  and a.channel = b.channel
  and a.channel_name is not distinct from b.channel_name;

create unique index if not exists uq_job_postings_channel
  on public.job_postings (
    vacancy_id, channel,
    coalesce(channel_name, ''));

-- ---------------------------------------------------------------------------
-- Background checks: one live check of each type per application
-- ---------------------------------------------------------------------------
delete from public.background_checks a
using public.background_checks b
where a.ctid > b.ctid
  and a.application_id = b.application_id
  and a.check_type = b.check_type;

create unique index if not exists uq_background_checks_type
  on public.background_checks (application_id, check_type);

-- ---------------------------------------------------------------------------
-- Performance evidence: the same item is not recorded twice
-- ---------------------------------------------------------------------------
delete from public.performance_evidence a
using public.performance_evidence b
where a.ctid > b.ctid
  and a.employee_id = b.employee_id
  and a.cycle_id is not distinct from b.cycle_id
  and a.goal_id is not distinct from b.goal_id
  and a.competency_id is not distinct from b.competency_id
  and a.title = b.title
  and a.evidence_date = b.evidence_date;

create unique index if not exists uq_performance_evidence_item
  on public.performance_evidence (
    employee_id,
    coalesce(cycle_id, '00000000-0000-0000-0000-000000000000'::uuid),
    coalesce(goal_id, '00000000-0000-0000-0000-000000000000'::uuid),
    coalesce(competency_id, '00000000-0000-0000-0000-000000000000'::uuid),
    title, evidence_date);

-- ---------------------------------------------------------------------------
-- Probation objectives and improvement plan objectives: no duplicate titles
-- ---------------------------------------------------------------------------
delete from public.probation_objectives a
using public.probation_objectives b
where a.ctid > b.ctid and a.probation_id = b.probation_id and a.title = b.title;

create unique index if not exists uq_probation_objectives_title
  on public.probation_objectives (probation_id, title);

delete from public.improvement_plan_objectives a
using public.improvement_plan_objectives b
where a.ctid > b.ctid and a.plan_id = b.plan_id and a.title = b.title;

create unique index if not exists uq_improvement_plan_objectives_title
  on public.improvement_plan_objectives (plan_id, title);

-- Re-derive the evidence counts, which the duplicate evidence rows inflated.
update public.review_goal_ratings rg
   set evidence_count = app.count_rating_evidence(rg.review_id, rg.goal_id, null);
update public.review_competency_ratings rc
   set evidence_count = app.count_rating_evidence(rc.review_id, null, rc.competency_id);
