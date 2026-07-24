-- pgTAP: privileged profile columns cannot be changed by the row owner.
begin;
create extension if not exists pgtap with schema extensions;

select plan(3);

set local role authenticated;
set local request.jwt.claims to
  '{"sub":"11111111-1111-1111-1111-111111111106","role":"authenticated"}';

-- Own harmless fields are editable.
select lives_ok(
  $$update public.profiles
      set full_name = 'Nyasha Banda-Test'
    where id = '11111111-1111-1111-1111-111111111106'$$,
  'User can update own name'
);

-- Protected columns are rejected even on the own row (any change counts;
-- a deactivated user is already blocked by the RLS USING clause).
select throws_ok(
  $$update public.profiles
      set is_active = false
    where id = '11111111-1111-1111-1111-111111111106'$$,
  '42501',
  'Not allowed to change protected profile fields',
  'User cannot change own is_active'
);

select throws_ok(
  $$update public.profiles
      set email = 'stolen@zimgroup.example'
    where id = '11111111-1111-1111-1111-111111111106'$$,
  '42501',
  'Not allowed to change protected profile fields',
  'User cannot change own email'
);

select * from finish();
rollback;
