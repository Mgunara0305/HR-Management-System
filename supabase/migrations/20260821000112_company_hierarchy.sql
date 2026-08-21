-- =============================================================================
-- Release candidate / Migration 112: the group is a tree, not a list
-- =============================================================================
--
-- `companies` had one relationship: `organisation_id`. Every company was a
-- sibling of every other, which cannot express the actual group:
--
--   Ensign Holdings
--     Tarand Investments        → Flora Gas, Flora Solar and Tech,
--                                 Global Energies Africa, New Impetus, Mountplus
--     Redeem Resources Africa   → Continental Treasures Mining,
--                                 Continental Treasures Trading,
--                                 Redeem Resources Explosives,
--                                 Ecomatt Foods → Ecomatt Butcheries,
--                                                 Sbali Chitsano, Ecomatt Farm
--     Granite Haven             → Hardware, Bakery, Construction,
--                                 Borehole Drilling, Shops
--     Prumac Connect
--
-- Three levels deep in two branches. A flat list cannot answer "show me
-- everything under Tarand", which is the question a group finance director
-- asks first.
--
-- ## What this changes about who sees what
--
-- **This widens access, deliberately, and it is the point of the migration.**
-- A person scoped to a parent company can now see the companies beneath it.
-- Nobody loses anything; some people gain the subtree below the company they
-- were already scoped to.
--
-- It is safe to apply before the structure exists: with no parent set, every
-- company's closure is itself alone and the behaviour is exactly as before.
-- The widening begins only when somebody sets a parent, which is a deliberate
-- act recorded in the audit log.
--
-- ## Why a closure table rather than a recursive query
--
-- `in_company_scope` and `has_permission_in_company` are called **once per
-- row** by row level security — that is the whole finding of migration 104 and
-- of the load test. Putting a recursive CTE inside them would run a tree walk
-- for every row read, which is precisely the shape this project has twice had
-- to undo. `company_closure` is maintained by trigger and read with an indexed
-- join, so the per-row cost stays a single index probe.
--
-- The closure is rebuilt whole on any change. At two dozen companies that is
-- cheaper than incremental maintenance and has no partial-update bugs.

-- ---------------------------------------------------------------- parent ----
alter table public.companies
  add column if not exists parent_company_id uuid references public.companies(id);

comment on column public.companies.parent_company_id is
  'Immediate parent in the group structure. Null for the group holding company.';

create index if not exists idx_companies_parent
  on public.companies (parent_company_id)
  where parent_company_id is not null;

-- --------------------------------------------------------------- closure ----
create table if not exists public.company_closure (
  ancestor_id   uuid not null references public.companies(id) on delete cascade,
  descendant_id uuid not null references public.companies(id) on delete cascade,
  depth         integer not null,
  primary key (ancestor_id, descendant_id)
);

comment on table public.company_closure is
  'Derived. Every (ancestor, descendant) pair including each company as its own '
  'ancestor at depth 0. Maintained by trigger; never write to it directly.';

create index if not exists idx_company_closure_descendant
  on public.company_closure (descendant_id, ancestor_id);

alter table public.company_closure enable row level security;
alter table public.company_closure force row level security;

-- Readable by any signed-in user: it is structure, not content, and the
-- company rows it references are themselves protected. Not writable by anyone
-- through the API — the trigger below is the only writer, and it runs as the
-- definer.
drop policy if exists company_closure_select on public.company_closure;
create policy company_closure_select on public.company_closure
  for select using ((select app.is_active_user()));

-- Supabase's default privileges grant ALL on any new table in `public` to
-- both `anon` and `authenticated` — including TRUNCATE, TRIGGER and
-- REFERENCES. A new table is therefore wide open until it is explicitly shut,
-- and the security suite asserts exactly that ("anon holds no table privilege
-- anywhere in public"). It caught this one.
--
-- `anon` gets nothing at all. `authenticated` gets select, and row level
-- security above decides which rows that returns.
revoke all on public.company_closure from anon, authenticated;
grant select on public.company_closure to authenticated;

-- ------------------------------------------------------------ maintenance ----
-- Two statements, deliberately, not one data-modifying CTE. Every branch of a
-- CTE reads the same snapshot, so a `wipe as (delete ...)` sibling is invisible
-- to the insert beside it and the whole rebuild fails on the primary key the
-- second time it runs.
create or replace function app.rebuild_company_closure()
returns void
language sql
security definer
set search_path = public, app, pg_temp
as $$
  delete from public.company_closure;

  with recursive tree as (
    select c.id as ancestor_id, c.id as descendant_id, 0 as depth
    from public.companies c
    union all
    select t.ancestor_id, c.id, t.depth + 1
    from tree t
    join public.companies c on c.parent_company_id = t.descendant_id
  )
  insert into public.company_closure (ancestor_id, descendant_id, depth)
  select ancestor_id, descendant_id, depth from tree;
$$;

revoke all on function app.rebuild_company_closure() from public, anon, authenticated;

/**
 * Refuse a parent that would make a company its own ancestor.
 *
 * Without this, one mistaken edit in the companies screen detaches an entire
 * branch from the group and makes the closure rebuild loop. A cycle in an
 * access-control tree is not a data-quality problem, it is an outage.
 */
create or replace function app.guard_company_parent()
returns trigger
language plpgsql
security definer
set search_path = public, app, pg_temp
as $$
begin
  if new.parent_company_id is null then
    return new;
  end if;

  if new.parent_company_id = new.id then
    raise exception 'A company cannot be its own parent';
  end if;

  if exists (
    with recursive up as (
      select c.id, c.parent_company_id
      from public.companies c where c.id = new.parent_company_id
      union all
      select c.id, c.parent_company_id
      from public.companies c join up on c.id = up.parent_company_id
    )
    select 1 from up where up.id = new.id
  ) then
    raise exception 'That parent would create a cycle in the group structure';
  end if;

  return new;
end;
$$;

drop trigger if exists trg_companies_parent_guard on public.companies;
create trigger trg_companies_parent_guard
  before insert or update of parent_company_id on public.companies
  for each row execute function app.guard_company_parent();

create or replace function app.companies_closure_sync()
returns trigger
language plpgsql
security definer
set search_path = public, app, pg_temp
as $$
begin
  perform app.rebuild_company_closure();
  return null;
end;
$$;

drop trigger if exists trg_companies_closure on public.companies;
create trigger trg_companies_closure
  after insert or update of parent_company_id or delete on public.companies
  for each statement execute function app.companies_closure_sync();

-- Seed the closure for whatever already exists.
select app.rebuild_company_closure();

-- --------------------------------------------------- scope, widened by tree --
--
-- Both functions previously compared the scoped company to the target with
-- `=`. They now ask whether the scoped company is the target *or an ancestor
-- of it*, which is one indexed join against the closure.
--
-- Everything else about them is unchanged: same permission model, same
-- group-access escape hatch, same validity dating on role assignments.

create or replace function app.in_company_scope(target_company uuid)
returns boolean
language sql
stable security definer
set search_path = 'public', 'pg_temp'
as $function$
  select
    exists (
      select 1
      from public.user_company_scopes s
      join public.company_closure cl on cl.ancestor_id = s.company_id
      where s.user_id = auth.uid() and cl.descendant_id = target_company
    )
    or exists (
      select 1
      from public.user_roles ur
      join public.company_closure cl on cl.ancestor_id = ur.company_id
      where ur.user_id = auth.uid() and cl.descendant_id = target_company
        and ur.valid_from <= current_date
        and (ur.valid_to is null or ur.valid_to >= current_date)
    )
    or app.has_permission('organisation.group_access');
$function$;

create or replace function app.has_permission_in_company(perm text, target_company uuid)
returns boolean
language sql
stable security definer
set search_path to 'public', 'pg_temp'
as $function$
  select exists (
    select 1
    from public.user_roles ur
    join public.role_permissions rp on rp.role_id = ur.role_id
    join public.permissions p on p.id = rp.permission_id
    join public.profiles pr on pr.id = ur.user_id
    where ur.user_id = auth.uid()
      and pr.is_active
      and p.key = perm
      and ur.valid_from <= current_date
      and (ur.valid_to is null or ur.valid_to >= current_date)
      and (
        -- role bound to this company, or to one above it in the group
        exists (
          select 1 from public.company_closure cl
          where cl.ancestor_id = ur.company_id
            and cl.descendant_id = target_company
        )
        or (
          -- group-wide role: needs explicit company scope or the
          -- group-wide access permission
          ur.company_id is null
          and (
            exists (
              select 1
              from public.user_company_scopes s
              join public.company_closure cl on cl.ancestor_id = s.company_id
              where s.user_id = auth.uid() and cl.descendant_id = target_company
            )
            or exists (
              select 1
              from public.role_permissions rp2
              join public.permissions p2 on p2.id = rp2.permission_id
              where rp2.role_id = ur.role_id
                and p2.key = 'organisation.group_access'
            )
          )
        )
      )
  );
$function$;

-- `authenticated` must keep EXECUTE on both.
--
-- A row-level-security policy expression is evaluated as the **querying**
-- role, not as the policy or table owner. These two functions appear in
-- policies on almost every table in the schema, so revoking execute from
-- `authenticated` does not harden anything — it makes every read fail with
-- "permission denied for function in_company_scope". An earlier draft of this
-- migration did exactly that and took the whole application down until it was
-- caught.
--
-- The protection is that both are SECURITY DEFINER with a pinned search_path
-- and answer only about `auth.uid()`, so a caller cannot ask them about
-- somebody else. That is the same shape as `app.has_permission` and
-- `app.is_active_user`, which have always been granted to `authenticated`.
revoke all on function app.in_company_scope(uuid) from public, anon;
revoke all on function app.has_permission_in_company(text, uuid) from public, anon;
grant execute on function app.in_company_scope(uuid) to authenticated;
grant execute on function app.has_permission_in_company(text, uuid) to authenticated;
