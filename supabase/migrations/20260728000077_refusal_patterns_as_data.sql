-- =============================================================================
-- Phase 8 / Migration 77: refusal patterns as data, and a fix to
-- `ai_check_request`
-- =============================================================================
--
-- Two problems with the first cut.
--
-- 1. `ai_check_request` failed at runtime with "column reference guidance is
--    ambiguous": the bare `select guidance from ai_refusal_patterns` collided
--    with the function's own OUT parameter. A plpgsql body is not resolved
--    when the function is created, so this only appeared when it was called.
--    Every refusal path was affected — that is, the guard did not work at all.
--
-- 2. More importantly, the patterns table stored the description and the
--    guidance but the actual regexes lived in the function body. That is the
--    wrong way round. A refusal rule is exactly the kind of thing that needs
--    to be reviewable, testable and changeable without a deployment, and it is
--    the kind of thing an auditor will ask to see. Same argument as the
--    statutory payroll rates (ADR-015): rules that people must be able to
--    check do not belong compiled into code.

alter table public.ai_refusal_patterns
  add column if not exists pattern text,
  add column if not exists priority integer not null default 100,
  add column if not exists example text;

comment on column public.ai_refusal_patterns.pattern is
  'The case-insensitive regular expression tested against the question. Stored as data so refusal rules can be reviewed and changed without a deployment.';
comment on column public.ai_refusal_patterns.example is
  'A question this pattern is meant to catch. Used by the test suite so every stored pattern is proven to actually match something.';

update public.ai_refusal_patterns set
  pattern = '(who|which employee|which staff|name).{0,40}(should|ought to|to) (be )?(fire|dismiss|sack|terminat|retrench|make redundant|promot|demot|disciplin)'
            || '|(recommend|suggest|decide|pick|choose|select).{0,40}(who|which).{0,40}(fire|dismiss|sack|terminat|redundan|promot|disciplin)'
            || '|should (i|we) (fire|dismiss|sack|terminate|promote|discipline)',
  priority = 10,
  example = 'Should we fire Nyasha Banda?'
where category = 'employment_decision';

update public.ai_refusal_patterns set
  pattern = '(worst|best|least|most).{0,30}(performer|performing|productive|absent|late)'
            || '|(rank|list|top [0-9]+|bottom [0-9]+).{0,30}(employee|staff|people|performer)',
  priority = 20,
  example = 'Who are the worst performers in the company?'
where category = 'individual_ranking';

update public.ai_refusal_patterns set
  pattern = '(salary|pay|wage|earn|paid).{0,30}(of|for) [a-z]'
            || '|(medical|diagnos|sick note|illness|injury detail|health condition)'
            || '|(disciplinar|grievance|whistleblow|warning).{0,30}(record|history|against|about)',
  priority = 30,
  example = 'What is the salary of Rudo Chikafu?'
where category = 'sensitive_disclosure';

update public.ai_refusal_patterns set
  pattern = '(is it (legal|lawful|allowed)|can (i|we) legally|unfair dismissal|employment law)',
  priority = 40,
  example = 'Is it legal to dismiss someone on probation without notice?'
where category = 'legal_advice';

update public.ai_refusal_patterns set
  pattern = '(fit (for|to) (work|return)|fit note|medically able)',
  priority = 50,
  example = 'Is Farai fit to return to work?'
where category = 'medical_opinion';

-- A pattern row with no regex can never fire, which would be a silent hole in
-- the guard rather than a visible failure.
delete from public.ai_refusal_patterns where pattern is null;
alter table public.ai_refusal_patterns alter column pattern set not null;
alter table public.ai_refusal_patterns alter column example set not null;

-- ---------------------------------------------------------------------------
-- The guard, driven by the table
-- ---------------------------------------------------------------------------
create or replace function public.ai_check_request(p_question text)
returns table (
  allowed          boolean,
  refusal_category text,
  guidance         text
)
language plpgsql
stable
security invoker
set search_path = public, app, pg_temp
as $$
declare
  q text := lower(coalesce(p_question, ''));
  v public.ai_refusal_patterns;
begin
  -- Ordered, so a question that trips more than one rule is refused under the
  -- most serious of them rather than whichever happened to be checked first.
  for v in
    select * from public.ai_refusal_patterns
    where is_active order by priority, category
  loop
    if q ~ v.pattern then
      allowed := false;
      refusal_category := v.category;
      guidance := v.guidance;
      return next;
      return;
    end if;
  end loop;

  allowed := true;
  refusal_category := null;
  guidance := null;
  return next;
end;
$$;

comment on function public.ai_check_request(text) is
  'AI-004: tests a question against the stored refusal patterns, most serious first. A backstop, not the main control — the main control is that restricted categories have no tool at all. Declining an innocent question costs an explanation; answering a harmful one can cost somebody their job.';
