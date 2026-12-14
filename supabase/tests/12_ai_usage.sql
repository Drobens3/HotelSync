-- ai_usage: insert only through the private definer, RLS visibility, daily spend, structural lockdown of helper functions.
begin;
\i _helpers.sql
\i _fixture_ops.sql
select t.mk_user(t.u(9), 'super@example.test');
update public.profiles set platform_role = 'super_admin' where id = t.u(9);

-- Privileged recording path (as the definer owner).
select private.record_ai_usage(t.u(100), t.u(2), 'hotel', 'front-desk-agent', 'claude-sonnet-5-5', 1000, 200, 1500000);
select private.record_ai_usage(t.u(100), t.u(2), 'hotel', 'front-desk-agent', 'claude-sonnet-5-5', 500, 100, 250000);
select private.record_ai_usage(t.u(200), t.u(7), 'hotel', 'night-audit-agent', 'claude-haiku-4-5', 100, 10, 90000);
select private.record_ai_usage(null, t.u(9), 'dev', 'database-engineer', 'claude-sonnet-5-5', 4000, 800, 3000000);
insert into public.ai_usage (organization_id, user_id, agent_kind, agent_id, model, input_tokens, output_tokens, cost_usd_micros, created_at)
  values (t.u(100), t.u(2), 'hotel', 'front-desk-agent', 'claude-sonnet-5-5', 1, 1, 7000000, now() - interval '2 days');

-- constraints
select t.throws('hotel usage needs an organization', $$select private.record_ai_usage(null, null, 'hotel', 'a', 'm', 1, 1, 1)$$, '%ai_usage_check%');
select t.throws('dev usage must not carry an organization', $$select private.record_ai_usage(t.u(100), null, 'dev', 'a', 'm', 1, 1, 1)$$, '%ai_usage_check%');
select t.throws('negative cost rejected', $$select private.record_ai_usage(t.u(100), null, 'hotel', 'a', 'm', 1, 1, -1)$$, '%cost_usd_micros%');
select t.throws('negative tokens rejected', $$select private.record_ai_usage(t.u(100), null, 'hotel', 'a', 'm', -1, 1, 1)$$, '%input_tokens%');
select t.throws('unknown agent kind rejected', $$select private.record_ai_usage(null, null, 'robot', 'a', 'm', 1, 1, 1)$$, '%agent_kind%');

-- clients cannot write
select t.as_user(t.u(2));
select t.throws('client cannot insert usage', $$insert into public.ai_usage (organization_id, agent_kind, agent_id, model, input_tokens, output_tokens, cost_usd_micros) values (t.u(100), 'hotel', 'a', 'm', 1, 1, 1)$$, 'permission denied%');
select t.throws('client cannot update usage', $$update public.ai_usage set cost_usd_micros = 0$$, 'permission denied%');
select t.throws('client cannot delete usage', $$delete from public.ai_usage$$, 'permission denied%');
select t.throws('client cannot call record_ai_usage', $$select private.record_ai_usage(t.u(100), null, 'hotel', 'a', 'm', 1, 1, 1)$$, 'permission denied%');
select t.throws('no public wrapper exists', $$select public.record_ai_usage(1)$$, '%does not exist%');

-- visibility
select t.q_eq('org member sees own org rows only (3, including the old one)', $$select count(*)::text from public.ai_usage$$, '3');
select t.q_eq('org member sees no dev rows', $$select count(*)::text from public.ai_usage where agent_kind = 'dev'$$, '0');
select t.as_user(t.u(7));
select t.q_eq('other org sees only its row', $$select count(*)::text from public.ai_usage$$, '1');
select t.q_eq('other org cannot see org A rows', $$select count(*)::text from public.ai_usage where organization_id = t.u(100)$$, '0');
select t.as_user(t.u(9));
select t.q_eq('super_admin sees dev rows', $$select count(*)::text from public.ai_usage where agent_kind = 'dev'$$, '1');
select t.q_eq('super_admin does not see hotel rows (no implicit tenant access)', $$select count(*)::text from public.ai_usage where agent_kind = 'hotel'$$, '0');
select t.as_anon();
select t.throws('anon cannot read usage', $$select * from public.ai_usage$$, 'permission denied%');
select t.throws('anon cannot call ai_spend_today', $$select public.ai_spend_today('dev')$$, 'permission denied%');

-- ai_spend_today (USD micros, since 00:00 UTC, RLS-scoped)
select t.as_user(t.u(2));
select t.eq('hotel spend today for org A = 1500000 + 250000 (2-day-old row excluded)', public.ai_spend_today('hotel', t.u(100))::text, '1750000');
select t.eq('org A member asking about org B sees 0', public.ai_spend_today('hotel', t.u(200))::text, '0');
select t.eq('non-super_admin sees 0 dev spend', public.ai_spend_today('dev')::text, '0');
select t.throws('hotel needs an org', $$select public.ai_spend_today('hotel')$$, 'organization is required for hotel agents');
select t.throws('invalid kind', $$select public.ai_spend_today('robot')$$, 'invalid agent kind');
select t.as_user(t.u(9));
select t.eq('super_admin sees dev spend', public.ai_spend_today('dev')::text, '3000000');
select t.as_user(t.u(7));
select t.eq('org B spend', public.ai_spend_today('hotel', t.u(200))::text, '90000');

-- structural: internal helpers are not callable by clients
select t.as_admin();
select t.q_eq('no client role can execute internal private helpers',
  $$select count(*)::text from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'private'
      and p.proname in ('post_entry','record_ai_usage','require_auth','caller_role','authorize','property_today','folio_balance',
                        'type_availability','close_room_tasks','seed_demo_operations','seed_demo_base','seed_demo_property','looks_like_card_number')
      and (has_function_privilege('authenticated', p.oid, 'execute') or has_function_privilege('anon', p.oid, 'execute'))$$, '0');
select t.q_eq('anon can execute no function in public or private',
  $$select count(*)::text from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname in ('public','private') and has_function_privilege('anon', p.oid, 'execute')$$, '0');
select t.q_eq('every public wrapper added in Phase 4 is security invoker',
  $$select count(*)::text from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public' and p.prosecdef
      and p.proname in ('create_reservation','cancel_reservation','assign_room','check_in','check_out','mark_no_show','search_availability',
                        'post_charge','record_payment','record_refund','adjust_folio','get_folio','update_room_status','create_housekeeping_task',
                        'start_housekeeping_task','complete_housekeeping_task','ai_spend_today','get_dashboard')$$, '0');
select t.q_eq('every definer function in public/private pins search_path to empty',
  $$select count(*)::text from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname in ('public','private') and p.prosecdef
      and not coalesce(p.proconfig @> array['search_path=""'], false)$$, '0');
select t.q_eq('RLS enabled on all new tables',
  $$select count(*)::text from pg_class c where c.relnamespace = 'public'::regnamespace and c.relkind = 'r'
      and c.relname in ('folios','folio_entries','housekeeping_tasks','reservation_history','ai_usage') and not c.relrowsecurity$$, '0');
rollback;
