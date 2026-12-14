-- =====================================================================================
-- HotelSync: promote EXACTLY ONE existing account to platform super_admin.
-- Run ONLY by the project owner, in the Supabase SQL Editor (privileged role). Browsers cannot do this:
-- authenticated users have no UPDATE privilege on profiles.platform_role.
--
-- 1) Sign up in the app first (the account must exist in auth.users).
-- 2) Put YOUR email in v_target_email below (the only line you edit).
-- 3) Run the whole script. It aborts, changing nothing, if:
--      - no account has that email,
--      - the email matches more than one account,
--      - a DIFFERENT account is already super_admin (only one is allowed).
-- Never auto-promote the first user; never run this with an email you do not control.
-- =====================================================================================
do $$
declare
  v_target_email constant text := 'CHANGE-ME@example.com';   -- <== EDIT THIS LINE ONLY
  v_matches int;
  v_id      uuid;
  v_other   int;
  v_current text;
begin
  select count(*), min(u.id::text)::uuid into v_matches, v_id
  from auth.users u where lower(u.email) = lower(btrim(v_target_email));
  if v_matches = 0 then
    raise exception 'promote-super-admin: no auth user with email %', v_target_email;
  elsif v_matches > 1 then
    raise exception 'promote-super-admin: email % matches % accounts; refusing', v_target_email, v_matches;
  end if;

  select platform_role into v_current from public.profiles where id = v_id;
  if v_current is null then
    raise exception 'promote-super-admin: account has no profile row (trigger missing?)';
  end if;

  select count(*) into v_other from public.profiles where platform_role = 'super_admin' and id <> v_id;
  if v_other > 0 then
    raise exception 'promote-super-admin: a different super_admin already exists; refusing (exactly one allowed)';
  end if;

  if v_current = 'super_admin' then
    raise notice 'account is already super_admin; nothing changed';
    return;
  end if;

  update public.profiles set platform_role = 'super_admin' where id = v_id;
  insert into public.audit_logs (organization_id, actor_id, action, entity, entity_id, details)
  values (null, null, 'platform.super_admin_promoted', 'profile', v_id, jsonb_build_object('method', 'manual-sql'));
  raise notice 'promoted 1 account to super_admin';
end $$;

-- Verify: exactly one super_admin should be listed.
select u.email, p.platform_role from auth.users u join public.profiles p on p.id = u.id
where p.platform_role = 'super_admin';
