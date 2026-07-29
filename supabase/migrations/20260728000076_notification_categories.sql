-- =============================================================================
-- Phase 8 / Migration 76: notification categories and honoured preferences
-- (NTF-001)
-- =============================================================================
--
-- `notification_preferences` has existed since Phase 1 and the profile screen
-- writes to it, but nothing ever read it: `app.notify_user` inserted every
-- notification regardless. A preferences screen that changes nothing is worse
-- than no preferences screen, because people believe it.
--
-- Fixing that raises the question the original design skipped: some
-- notifications must not be switchable off. You cannot opt out of being told
-- about your own disciplinary hearing, a policy you are required to
-- acknowledge, or a safety alert. So a category declares whether it is
-- mandatory, and preferences are only consulted for categories that are not.
--
-- The reason mandatory lives on the category rather than in the calling code
-- is that the calling code is where somebody will one day add an exception.

create table public.notification_categories (
  code          text primary key,
  name          text not null,
  description   text not null,
  -- Which notification types belong here. Types are dotted
  -- (`discipline.hearing.scheduled`); the first segment is the category.
  -- Mandatory categories cannot be switched off by the recipient.
  is_mandatory  boolean not null default false,
  mandatory_reason text,
  default_in_app boolean not null default true,
  default_email  boolean not null default true,
  default_sms    boolean not null default false,
  default_whatsapp boolean not null default false,
  display_order  integer not null default 100,
  created_at     timestamptz not null default now(),
  constraint notification_categories_reason_required
    check (not is_mandatory or mandatory_reason is not null)
);

comment on table public.notification_categories is
  'NTF-001: the catalogue of notification categories. A mandatory category cannot be switched off — you cannot opt out of being told about a decision that affects you or an obligation you must meet — and must say why it is mandatory.';

insert into public.notification_categories
  (code, name, description, is_mandatory, mandatory_reason,
   default_email, default_sms, display_order) values
  ('system', 'System and account',
   'Account changes, sign-in alerts, service messages.',
   true, 'Security messages about your own account must always reach you.',
   true, false, 10),
  ('discipline', 'Disciplinary',
   'Allegations, hearing notices, outcomes and appeals concerning you.',
   true, 'Natural justice requires that a person is notified of a hearing and its outcome. This cannot be waived by a preference setting.',
   true, true, 20),
  ('grievance', 'Grievance',
   'Progress and outcome of a grievance you raised or that concerns you.',
   true, 'A party to a grievance must be told how it is handled.',
   true, false, 30),
  ('safety', 'Health and safety',
   'Incidents, hazards and safety alerts.',
   true, 'A safety alert may concern immediate physical risk.',
   true, true, 40),
  ('policy', 'Policies',
   'Policies you are required to read and acknowledge.',
   true, 'An acknowledgement obligation is only fair if the person was told about it.',
   true, false, 50),
  ('payroll', 'Payroll',
   'Payslip availability and pay-related messages.',
   true, 'A person must be able to see what they were paid and when.',
   true, false, 60),
  ('contract', 'Contract and probation',
   'Contract expiry, probation reviews and confirmation decisions.',
   true, 'A decision about continued employment must reach the person it concerns.',
   true, false, 70),
  ('leave', 'Leave and absence',
   'Leave request decisions and balance reminders.',
   false, null, true, false, 80),
  ('attendance', 'Attendance', 'Timesheet and rostering messages.',
   false, null, false, false, 90),
  ('approval', 'Approvals awaiting you',
   'Items queued for your decision.',
   false, null, true, false, 100),
  ('performance', 'Performance',
   'Review cycles, objectives and feedback requests.',
   false, null, true, false, 110),
  ('training', 'Training',
   'Course enrolment, completion and certificate expiry.',
   false, null, true, false, 120),
  ('recruitment', 'Recruitment',
   'Vacancy, application and interview activity.',
   false, null, true, false, 130),
  ('assets', 'Assets', 'Assignments, returns and acknowledgements.',
   false, null, false, false, 140),
  ('expenses', 'Travel and expenses', 'Claim decisions and advances.',
   false, null, true, false, 150),
  ('helpdesk', 'Helpdesk', 'Ticket updates and responses.',
   false, null, true, false, 160),
  ('engagement', 'Engagement', 'Survey invitations and recognition.',
   false, null, false, false, 170),
  ('report', 'Reports', 'Scheduled report delivery.',
   false, null, true, false, 180),
  ('onboarding', 'Onboarding', 'Onboarding tasks and progress.',
   false, null, true, false, 190),
  ('offboarding', 'Offboarding', 'Clearance and final settlement.',
   false, null, true, false, 200)
on conflict (code) do nothing;

-- Point the existing preferences table at the catalogue. Anything already
-- stored against a category that is not in the catalogue is removed rather
-- than blocking the constraint: it could never have had an effect anyway.
delete from public.notification_preferences p
where not exists (select 1 from public.notification_categories c
                  where c.code = p.category);

alter table public.notification_preferences
  add constraint notification_preferences_category_fkey
  foreign key (category) references public.notification_categories (code)
  on delete cascade;

-- ---------------------------------------------------------------------------
-- Resolving a type to its category
-- ---------------------------------------------------------------------------
create or replace function app.notification_category(p_type text)
returns text
language sql
stable
set search_path = public, pg_temp
as $$
  select coalesce(
    (select c.code from public.notification_categories c
     where c.code = split_part(p_type, '.', 1)),
    'system');
$$;

comment on function app.notification_category(text) is
  'Maps a dotted notification type to its category, falling back to `system` — an unrecognised type is treated as mandatory rather than silently droppable.';

-- ---------------------------------------------------------------------------
-- Preferences, honoured
-- ---------------------------------------------------------------------------
create or replace function app.notification_channels(
  p_user_id uuid,
  p_type    text
)
returns table (channel text, enabled boolean, forced boolean)
language plpgsql
stable
security definer
set search_path = public, app, pg_temp
as $$
declare
  v_cat public.notification_categories;
  v_pref public.notification_preferences;
begin
  select * into v_cat from public.notification_categories
   where code = app.notification_category(p_type);
  select * into v_pref from public.notification_preferences
   where user_id = p_user_id and category = v_cat.code;

  -- Mandatory means the recipient cannot switch the category off. It does not
  -- mean every channel is used: the category's own defaults still decide
  -- which channels are appropriate. A disciplinary hearing notice goes by
  -- in-app, email and SMS because it is time-critical; it does not go by
  -- WhatsApp merely because it is mandatory.
  return query
  select x.ch,
         case when v_cat.is_mandatory then x.def
              else coalesce(x.pref, x.def) end,
         v_cat.is_mandatory and x.def
  from (values
    ('in_app',   v_pref.in_app,    v_cat.default_in_app),
    ('email',    v_pref.email,     v_cat.default_email),
    ('sms',      v_pref.sms,       v_cat.default_sms),
    ('whatsapp', v_pref.whatsapp,  v_cat.default_whatsapp)
  ) as x(ch, pref, def);
end;
$$;

comment on function app.notification_channels(uuid, text) is
  'NTF-001: the channels a notification should go out on, applying the recipient''s preferences except where the category is mandatory.';

-- Replace `notify_user` so preferences actually take effect. The in-app
-- record is always written — it is the audit trail of what the system tried
-- to tell somebody — but a channel the recipient switched off is recorded as
-- `skipped` rather than queued, which is visible and explains itself.
create or replace function app.notify_user(
  p_user_id     uuid,
  p_type        text,
  p_title       text,
  p_body        text default null,
  p_company_id  uuid default null,
  p_entity_type text default null,
  p_entity_id   uuid default null,
  p_action_path text default null,
  p_priority    text default 'normal',
  p_logical_key text default null
)
returns uuid
language plpgsql
security definer
set search_path = public, app, pg_temp
as $$
declare
  v_id uuid;
  v_ch record;
begin
  insert into public.notifications (
    user_id, type, title, body, company_id,
    entity_type, entity_id, action_path, priority, logical_key
  ) values (
    p_user_id, p_type, p_title, p_body, p_company_id,
    p_entity_type, p_entity_id, p_action_path, p_priority, p_logical_key
  )
  on conflict (user_id, logical_key) where logical_key is not null
  do nothing
  returning id into v_id;

  if v_id is null then
    return null;  -- de-duplicated; nothing further to queue
  end if;

  for v_ch in select * from app.notification_channels(p_user_id, p_type) loop
    insert into public.notification_deliveries (notification_id, channel, status, error)
    values (
      v_id, v_ch.channel,
      case when v_ch.enabled then 'pending' else 'skipped' end,
      case when v_ch.enabled then null
           else 'Recipient switched this channel off for ' ||
                app.notification_category(p_type) end
    );
  end loop;

  return v_id;
end;
$$;

comment on function app.notify_user(uuid, text, text, text, uuid, text, uuid, text, text, text) is
  'NTF-001: records a notification and queues it on the channels the recipient has left enabled. Mandatory categories ignore preferences. The in-app record is always written so there is a trail of what the system tried to say.';

-- ---------------------------------------------------------------------------
-- RLS and privileges
-- ---------------------------------------------------------------------------
alter table public.notification_categories enable row level security;
alter table public.notification_categories force row level security;

create policy notification_categories_select on public.notification_categories
  for select to authenticated using ((select app.is_active_user()));

revoke all on public.notification_categories from anon, authenticated;
grant select on public.notification_categories to authenticated;

revoke all on function app.notification_category(text) from public, anon;
revoke all on function app.notification_channels(uuid, text) from public, anon;
grant execute on function app.notification_category(text) to authenticated;
-- The preferences screen needs to show which switches are forced and why.
grant execute on function app.notification_channels(uuid, text) to authenticated;
