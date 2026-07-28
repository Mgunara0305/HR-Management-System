-- =============================================================================
-- Phase 6 / Migration 62: natural keys for the relations and safety records
-- =============================================================================
--
-- The same defect Phase 5 had (migration 52), found the same way: re-running
-- the development seed inserted a second copy of an injury, because
-- `on conflict do nothing` does nothing without a constraint to conflict on.
-- A test that had passed then failed, correctly — one incident had two injury
-- records for the same person.
--
-- In production this would mean an employee's injury counted twice in the
-- statistics, and days lost double-counted.
--
-- Existing duplicates are removed first, keeping the earliest row.

-- One injury record per person per incident.
delete from public.hse_injuries a
using public.hse_injuries b
where a.ctid > b.ctid
  and a.incident_id = b.incident_id
  and a.employee_id is not distinct from b.employee_id
  and a.person_name is not distinct from b.person_name
  and a.injury_type = b.injury_type;

create unique index if not exists uq_hse_injuries_person
  on public.hse_injuries (
    incident_id,
    coalesce(employee_id, '00000000-0000-0000-0000-000000000000'::uuid),
    coalesce(person_name, ''),
    injury_type);

-- One involvement record per person per incident.
delete from public.hse_incident_people a
using public.hse_incident_people b
where a.ctid > b.ctid
  and a.incident_id = b.incident_id
  and a.employee_id is not distinct from b.employee_id
  and a.person_name is not distinct from b.person_name;

create unique index if not exists uq_hse_incident_people_person
  on public.hse_incident_people (
    incident_id,
    coalesce(employee_id, '00000000-0000-0000-0000-000000000000'::uuid),
    coalesce(person_name, ''));

-- One investigation per incident.
delete from public.hse_investigations a
using public.hse_investigations b
where a.ctid > b.ctid and a.incident_id = b.incident_id;

create unique index if not exists uq_hse_investigations_incident
  on public.hse_investigations (incident_id);

-- Findings and actions are described by their text within their parent.
delete from public.hse_inspection_findings a
using public.hse_inspection_findings b
where a.ctid > b.ctid
  and a.inspection_id = b.inspection_id and a.finding = b.finding;

create unique index if not exists uq_hse_inspection_findings_text
  on public.hse_inspection_findings (inspection_id, finding);

delete from public.hse_actions a
using public.hse_actions b
where a.ctid > b.ctid
  and a.incident_id is not distinct from b.incident_id
  and a.inspection_id is not distinct from b.inspection_id
  and a.action = b.action;

create unique index if not exists uq_hse_actions_text
  on public.hse_actions (
    coalesce(incident_id, '00000000-0000-0000-0000-000000000000'::uuid),
    coalesce(inspection_id, '00000000-0000-0000-0000-000000000000'::uuid),
    action);

delete from public.grievance_actions a
using public.grievance_actions b
where a.ctid > b.ctid and a.grievance_id = b.grievance_id and a.action = b.action;

create unique index if not exists uq_grievance_actions_text
  on public.grievance_actions (grievance_id, action);

-- One allegation text per case, and one investigation per disciplinary case.
delete from public.disciplinary_allegations a
using public.disciplinary_allegations b
where a.ctid > b.ctid and a.case_id = b.case_id and a.allegation = b.allegation;

create unique index if not exists uq_disciplinary_allegations_text
  on public.disciplinary_allegations (case_id, allegation);

delete from public.disciplinary_investigations a
using public.disciplinary_investigations b
where a.ctid > b.ctid and a.case_id = b.case_id;

create unique index if not exists uq_disciplinary_investigations_case
  on public.disciplinary_investigations (case_id);

-- Refresh the people-involved count, which the duplicates inflated.
update public.hse_incidents i
   set people_involved_count = (
     select count(*) from public.hse_incident_people p where p.incident_id = i.id);
