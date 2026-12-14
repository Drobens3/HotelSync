-- Manual promotion, run ONLY by the project owner in the Supabase SQL Editor
-- (the SQL Editor runs as a privileged database role; browsers cannot do this).
-- 1) Replace the email below with YOUR account's email.
-- 2) Run step A, check exactly one row is returned, then run step B.
-- A. Identify the account
select u.id, u.email, p.platform_role from auth.users u join public.profiles p on p.id = u.id
where lower(u.email) = lower('first@example.test');
-- B. Promote exactly that account (fails loudly if 0 or >1 rows would change)
do $$
declare n int;
begin
  update public.profiles p set platform_role = 'super_admin'
  from auth.users u where u.id = p.id and lower(u.email) = lower('first@example.test');
  get diagnostics n = row_count;
  if n <> 1 then raise exception 'expected to promote exactly 1 account, would promote %', n; end if;
  raise notice 'promoted % account', n;
end $$;
-- C. Verify
select u.email, p.platform_role from auth.users u join public.profiles p on p.id = u.id order by u.email;
