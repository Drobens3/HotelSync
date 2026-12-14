-- Member directory (migration 20261221000001): lets any member of an organization read the display names and roles
-- of the other members of that same organization, so staff pickers and approval cards show names instead of short ids.
-- The profiles SELECT policy is NOT widened (still own row only). The function returns only user_id, display_name
-- and role: no email, no platform_role, nothing else from profiles or auth.users. A display name equal to the
-- email local part (the sign-up fallback in handle_new_user) is returned as null, so the directory never reveals
-- part of a co-worker's email address; the UI then shows the role and a short id instead.
-- Non-members get the same "not found" error as an unknown organization; anon has no EXECUTE.
create function private.list_organization_members_impl(p_organization_id uuid)
returns table (user_id uuid, display_name text, role text)
language plpgsql stable security definer set search_path = '' as $$
begin
  perform private.require_auth();
  perform private.authorize(p_organization_id, array['owner','manager','front_desk','housekeeping','accountant','viewer'], 'organization not found');
  return query
    select m.user_id,
           nullif(p.display_name, nullif(left(btrim(split_part(coalesce(u.email, ''), '@', 1)), 80), '')) as display_name,
           m.role
    from public.organization_members m
    left join public.profiles p on p.id = m.user_id
    left join auth.users u on u.id = m.user_id
    where m.organization_id = p_organization_id
    order by 2 nulls last, m.role, m.user_id;
end $$;
revoke all on function private.list_organization_members_impl(uuid) from public, anon;
grant execute on function private.list_organization_members_impl(uuid) to authenticated;

create function public.list_organization_members(p_organization_id uuid)
returns table (user_id uuid, display_name text, role text)
language sql stable security invoker set search_path = '' as $$
  select * from private.list_organization_members_impl(p_organization_id);
$$;
revoke all on function public.list_organization_members(uuid) from public, anon;
grant execute on function public.list_organization_members(uuid) to authenticated;
