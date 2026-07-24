-- =============================================================================
-- Phase 1 / Migration 8: permission catalogue and default system roles
-- =============================================================================
-- Reference data, not fictional seed data: these rows define the access
-- vocabulary of the application and ship with every environment.

-- ---------------------------------------------------------------------------
-- Permission catalogue
-- ---------------------------------------------------------------------------
insert into public.permissions (key, domain, description, is_sensitive) values
  -- Organisation
  ('organisation.read',          'organisation', 'View organisation structure', false),
  ('organisation.manage',        'organisation', 'Create and edit companies, branches, departments, grades, positions, calendars', false),
  ('organisation.group_access',  'organisation', 'Access records across every company in the group', true),

  -- Users, roles, security
  ('users.read',                 'users',        'View user accounts, roles, and scopes', false),
  ('users.manage',               'users',        'Invite, deactivate, and assign roles/scopes to users', true),
  ('roles.manage',               'users',        'Create roles and change role permissions', true),

  -- Employees (enforced from Phase 2)
  ('employees.read',             'employees',    'View employee records in scope', false),
  ('employees.manage',           'employees',    'Create and edit employee records in scope', false),
  ('employees.read_identity',    'employees',    'View national ID, passport, and identity documents', true),
  ('employees.read_bank',        'employees',    'View employee bank account details', true),
  ('employees.manage_bank',      'employees',    'Edit employee bank account details', true),
  ('employees.read_compensation','employees',    'View salaries and compensation', true),
  ('employees.manage_compensation','employees',  'Change salaries and compensation', true),
  ('employees.read_medical',     'employees',    'View medical information', true),
  ('employees.terminate',        'employees',    'Process terminations and archival', true),

  -- Documents
  ('documents.read',             'documents',    'View employee documents in scope', false),
  ('documents.manage',           'documents',    'Upload and manage employee documents', false),
  ('documents.read_confidential','documents',    'View confidential document categories', true),

  -- Leave and attendance (enforced from Phase 3)
  ('leave.read',                 'leave',        'View leave records in scope', false),
  ('leave.request',              'leave',        'Submit own leave requests', false),
  ('leave.approve',              'leave',        'Approve or reject leave in scope', false),
  ('leave.adjust',               'leave',        'Post manual leave adjustments', true),
  ('leave.configure',            'leave',        'Configure leave types and policies', false),
  ('attendance.read',            'attendance',   'View attendance in scope', false),
  ('attendance.record',          'attendance',   'Record or import attendance', false),
  ('attendance.correct',         'attendance',   'Approve attendance corrections', false),

  -- Payroll (enforced from Phase 4)
  ('payroll.read',               'payroll',      'View payroll data in scope', true),
  ('payroll.process',            'payroll',      'Prepare and calculate payroll runs', true),
  ('payroll.approve',            'payroll',      'Approve and lock payroll runs', true),
  ('payroll.reopen',             'payroll',      'Reopen locked payroll with authorisation', true),
  ('payroll.configure',          'payroll',      'Configure statutory rules, earnings, deductions', true),

  -- Talent (enforced from Phase 5)
  ('recruitment.read',           'recruitment',  'View vacancies and candidates', false),
  ('recruitment.manage',         'recruitment',  'Manage vacancies, candidates, interviews, offers', false),
  ('performance.read',           'performance',  'View performance reviews in scope', true),
  ('performance.manage',         'performance',  'Run reviews and manage goals in scope', false),
  ('training.read',              'training',     'View training records', false),
  ('training.manage',            'training',     'Manage courses, sessions, nominations', false),

  -- Employee relations (enforced from Phase 6)
  ('discipline.read',            'discipline',   'View disciplinary cases in scope', true),
  ('discipline.manage',          'discipline',   'Manage disciplinary cases', true),
  ('grievances.read',            'grievances',   'View grievance cases in scope', true),
  ('grievances.manage',          'grievances',   'Manage grievance cases', true),
  ('safety.read',                'safety',       'View safety incidents', false),
  ('safety.manage',              'safety',       'Manage safety incidents and inspections', false),

  -- Supporting operations (enforced from Phase 7)
  ('assets.read',                'assets',       'View asset registers and assignments', false),
  ('assets.manage',              'assets',       'Issue and return assets', false),
  ('expenses.read',              'expenses',     'View expense claims in scope', false),
  ('expenses.approve',           'expenses',     'Approve expense claims', false),
  ('loans.read',                 'loans',        'View loans and advances in scope', true),
  ('loans.manage',               'loans',        'Manage loans and advances', true),

  -- Workflows, reports, exports, audit, settings, AI
  ('workflows.read',             'workflows',    'View workflow instances in scope', false),
  ('reports.read',               'reports',      'Run reports in scope', false),
  ('reports.export',             'reports',      'Export report data', true),
  ('audit.read',                 'audit',        'View audit logs and login history', true),
  ('settings.read',              'settings',     'View system configuration', false),
  ('settings.manage',            'settings',     'Change system configuration', true),
  ('ai.query',                   'ai',           'Use the intelligent HR assistant', false),
  ('ai.query_sensitive',         'ai',           'Ask the assistant about compensation and cases', true)
on conflict (key) do nothing;

-- ---------------------------------------------------------------------------
-- Default roles
-- ---------------------------------------------------------------------------
insert into public.roles (key, name, description, is_system) values
  ('super_admin',        'System Super Administrator', 'Full system administration', true),
  ('group_hr_director',  'Group HR Director',          'Group-wide HR leadership', true),
  ('group_hr_admin',     'Group HR Administrator',     'Group-wide HR administration', true),
  ('company_hr_manager', 'Company HR Manager',         'HR management for assigned companies', true),
  ('hr_officer',         'HR Officer',                 'HR operations for assigned companies', true),
  ('payroll_manager',    'Payroll Manager',            'Payroll processing and approval', true),
  ('payroll_officer',    'Payroll Officer',            'Payroll preparation', true),
  ('finance_manager',    'Finance Manager',            'Financial review and approvals', true),
  ('finance_officer',    'Finance Officer',            'Financial processing', true),
  ('executive',          'Executive',                  'Executive dashboards and approvals', true),
  ('department_manager', 'Department Manager',         'Departmental management', true),
  ('line_manager',       'Line Manager',               'Direct report management', true),
  ('supervisor',         'Supervisor',                 'Team supervision', true),
  ('employee',           'Employee',                   'Employee self-service', true),
  ('recruitment_officer','Recruitment Officer',        'Recruitment administration', true),
  ('training_officer',   'Training Officer',           'Training administration', true),
  ('safety_officer',     'Health and Safety Officer',  'Safety administration', true),
  ('auditor',            'Auditor',                    'Read-only audit access', true),
  ('it_admin',           'IT Administrator',           'User access administration without HR data', true),
  ('viewer',             'Read-only Viewer',           'Read-only reporting access', true)
on conflict (key) do nothing;

-- ---------------------------------------------------------------------------
-- Role-permission mapping
-- ---------------------------------------------------------------------------
create or replace function app.grant_role_permissions(role_key text, perm_keys text[])
returns void
language sql
as $$
  insert into public.role_permissions (role_id, permission_id)
  select r.id, p.id
  from public.roles r
  join public.permissions p on p.key = any (perm_keys)
  where r.key = role_key
  on conflict do nothing;
$$;

-- Super admin: everything.
insert into public.role_permissions (role_id, permission_id)
select r.id, p.id from public.roles r cross join public.permissions p
where r.key = 'super_admin'
on conflict do nothing;

select app.grant_role_permissions('group_hr_director', array[
  'organisation.read','organisation.manage','organisation.group_access',
  'users.read','employees.read','employees.manage','employees.read_identity',
  'employees.read_bank','employees.read_compensation','employees.manage_compensation',
  'employees.terminate','documents.read','documents.manage','documents.read_confidential',
  'leave.read','leave.request','leave.approve','leave.adjust','leave.configure',
  'attendance.read','attendance.correct','payroll.read',
  'recruitment.read','recruitment.manage','performance.read','performance.manage',
  'training.read','training.manage','discipline.read','discipline.manage',
  'grievances.read','grievances.manage','safety.read','safety.manage',
  'assets.read','expenses.read','expenses.approve','loans.read',
  'workflows.read','reports.read','reports.export','audit.read',
  'settings.read','settings.manage','ai.query','ai.query_sensitive'
]);

select app.grant_role_permissions('group_hr_admin', array[
  'organisation.read','organisation.manage','organisation.group_access',
  'users.read','users.manage','employees.read','employees.manage',
  'employees.read_identity','documents.read','documents.manage',
  'leave.read','leave.request','leave.approve','leave.adjust','leave.configure',
  'attendance.read','attendance.record','attendance.correct',
  'recruitment.read','recruitment.manage','performance.read','performance.manage',
  'training.read','training.manage','safety.read',
  'assets.read','workflows.read','reports.read','reports.export',
  'settings.read','settings.manage','ai.query'
]);

select app.grant_role_permissions('company_hr_manager', array[
  'organisation.read','organisation.manage','users.read',
  'employees.read','employees.manage','employees.read_identity',
  'employees.read_bank','employees.read_compensation','employees.terminate',
  'documents.read','documents.manage','documents.read_confidential',
  'leave.read','leave.request','leave.approve','leave.adjust','leave.configure',
  'attendance.read','attendance.record','attendance.correct',
  'recruitment.read','recruitment.manage','performance.read','performance.manage',
  'training.read','training.manage','discipline.read','discipline.manage',
  'grievances.read','grievances.manage','safety.read','safety.manage',
  'assets.read','expenses.read','loans.read',
  'workflows.read','reports.read','reports.export',
  'settings.read','ai.query','ai.query_sensitive'
]);

select app.grant_role_permissions('hr_officer', array[
  'organisation.read','employees.read','employees.manage',
  'documents.read','documents.manage',
  'leave.read','leave.request','leave.approve',
  'attendance.read','attendance.record','attendance.correct',
  'recruitment.read','performance.read','training.read',
  'assets.read','workflows.read','reports.read','ai.query'
]);

select app.grant_role_permissions('payroll_manager', array[
  'organisation.read','employees.read','employees.read_bank','employees.read_compensation',
  'leave.read','attendance.read',
  'payroll.read','payroll.process','payroll.approve','payroll.reopen','payroll.configure',
  'loans.read','loans.manage','workflows.read','reports.read','reports.export',
  'settings.read','ai.query'
]);

select app.grant_role_permissions('payroll_officer', array[
  'organisation.read','employees.read','employees.read_bank','employees.read_compensation',
  'leave.read','attendance.read','payroll.read','payroll.process',
  'loans.read','workflows.read','reports.read','ai.query'
]);

select app.grant_role_permissions('finance_manager', array[
  'organisation.read','payroll.read','expenses.read','expenses.approve',
  'loans.read','loans.manage','workflows.read','reports.read','reports.export','ai.query'
]);

select app.grant_role_permissions('finance_officer', array[
  'organisation.read','expenses.read','loans.read','workflows.read','reports.read'
]);

select app.grant_role_permissions('executive', array[
  'organisation.read','organisation.group_access','employees.read',
  'leave.read','attendance.read','performance.read',
  'workflows.read','reports.read','reports.export','ai.query'
]);

select app.grant_role_permissions('department_manager', array[
  'organisation.read','employees.read','leave.read','leave.request','leave.approve',
  'attendance.read','attendance.correct','performance.read','performance.manage',
  'training.read','recruitment.read','assets.read','workflows.read','reports.read','ai.query'
]);

select app.grant_role_permissions('line_manager', array[
  'organisation.read','employees.read','leave.read','leave.request','leave.approve',
  'attendance.read','attendance.correct','performance.read','performance.manage',
  'training.read','workflows.read','ai.query'
]);

select app.grant_role_permissions('supervisor', array[
  'organisation.read','employees.read','leave.read','leave.request',
  'attendance.read','attendance.record','workflows.read'
]);

select app.grant_role_permissions('employee', array[
  'leave.request','ai.query'
]);

select app.grant_role_permissions('recruitment_officer', array[
  'organisation.read','recruitment.read','recruitment.manage',
  'documents.read','workflows.read','reports.read'
]);

select app.grant_role_permissions('training_officer', array[
  'organisation.read','employees.read','training.read','training.manage',
  'workflows.read','reports.read'
]);

select app.grant_role_permissions('safety_officer', array[
  'organisation.read','employees.read','safety.read','safety.manage',
  'workflows.read','reports.read'
]);

select app.grant_role_permissions('auditor', array[
  'organisation.read','audit.read','reports.read'
]);

select app.grant_role_permissions('it_admin', array[
  'organisation.read','users.read','users.manage','audit.read','settings.read'
]);

select app.grant_role_permissions('viewer', array[
  'organisation.read','reports.read'
]);
