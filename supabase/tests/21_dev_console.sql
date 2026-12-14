-- Development Agent Console tables and RPCs (migration 20261216000001). Author: Nova.
-- Non-admins see and do nothing; approval is hash-bound, single-use and expiring; outcomes only once.
begin;
\i _helpers.sql
select t.set_signing_secret();
select t.mk_user(t.u(1), 'console-admin@example.test');
select t.mk_user(t.u(2), 'plain-user@example.test');
update public.profiles set platform_role = 'super_admin' where id = t.u(1);

-- canonical payloads (the exact bytes hashed by the RPC)
select '{"agent_id":"ui-designer-apple-liquid-glass","base_commit_sha":"' || repeat('a', 40) || '","files":[{"action":"update","base_sha":"' || repeat('b', 40) || '","content":"export const A = 1;\n","path":"src/components/weather/WeatherCard.tsx"}],"summary":"why","title":"Change A"}' as canon1 \gset
select '{"agent_id":"ui-designer-apple-liquid-glass","base_commit_sha":"' || repeat('a', 40) || '","files":[{"action":"create","base_sha":null,"content":"# Hi\n","path":"docs/hello.md"}],"summary":"why","title":"Change B"}' as canon2 \gset

-- ---------------------------------------------------------------- anon + non-admin
select t.as_anon();
select t.throws('anon cannot call create_dev_proposal', format('select public.create_dev_proposal(null, %L)', :'canon1'), 'permission denied%');
select t.throws('anon cannot read proposals', 'select count(*) from public.dev_change_proposals', 'permission denied%');
select t.as_user(t.u(2));
select t.throws('plain user cannot create a proposal', format('select public.create_dev_proposal(null, %L)', :'canon1'), 'super_admin required');
select t.throws('plain user cannot create a conversation',
  $$insert into public.dev_agent_conversations (agent_id, title) values ('qa-engineer', 'x')$$, '%row-level security%');
select t.q_eq('plain user sees no dev spend', $$select public.ai_spend_today('dev')::text$$, '0');
select t.throws('plain user cannot record dev usage even when signed', $$select t.record_usage('dev', null, 'qa-engineer', 'm', 1, 1, 1)$$, 'insufficient privileges');

-- ---------------------------------------------------------------- super_admin: create
select t.as_user(t.u(1));
insert into public.dev_agent_conversations (id, agent_id, title) values (t.u(50), 'ui-designer-apple-liquid-glass', 'Weather card');
insert into public.dev_agent_messages (conversation_id, role, content) values (t.u(50), 'user', 'Show three days');
select (public.create_dev_proposal(t.u(50), :'canon1') ->> 'id') as p1 \gset
select (public.create_dev_proposal(null, :'canon2') ->> 'id') as p2 \gset
select t.q_eq('hash is SHA-256 of the exact canonical bytes',
  format($$select proposal_sha256 = encode(sha256(convert_to(%L, 'UTF8')), 'hex') from public.dev_change_proposals where id = %L$$, :'canon1', :'p1'), 'true');
select proposal_sha256 as sha1 from public.dev_change_proposals where id = :'p1' \gset
select proposal_sha256 as sha2 from public.dev_change_proposals where id = :'p2' \gset
select t.q_eq('new proposal is pending with 24h expiry',
  format($$select status || ':' || (expires_at between now() + interval '23 hours 59 minutes' and now() + interval '24 hours 1 minute') from public.dev_change_proposals where id = %L$$, :'p1'), 'pending:true');
select t.throws('direct INSERT into proposals is not allowed',
  format($$insert into public.dev_change_proposals (agent_id, title, summary, files, canonical_payload, proposal_sha256, created_by) values ('x1','t','s','[{}]','{}', repeat('0',64), %L)$$, t.u(1)), 'permission denied%');
select t.throws('direct UPDATE of a proposal status is not allowed',
  format($$update public.dev_change_proposals set status = 'approved' where id = %L$$, :'p1'), 'permission denied%');
select t.throws('denied path rejected by the database too',
  $$select public.create_dev_proposal(null, '{"agent_id":"qa-engineer","title":"t","summary":"s","files":[{"path":"supabase/migrations/x.sql","action":"create","content":"x"}]}')$$,
  'invalid file entry%');
select t.throws('traversal rejected by the database too',
  $$select public.create_dev_proposal(null, '{"agent_id":"qa-engineer","title":"t","summary":"s","files":[{"path":"docs/../netlify.toml","action":"create","content":"x"}]}')$$,
  'invalid file entry%');

-- ---------------------------------------------------------------- approval binding
select t.q_eq('wrong hash refused', format($$select public.approve_proposal(%L, repeat('0', 64)) ->> 'reason'$$, :'p1'), 'hash_mismatch');
select t.q_eq('other proposal''s hash refused', format($$select public.approve_proposal(%L, %L) ->> 'reason'$$, :'p1', :'sha2'), 'hash_mismatch');
select t.q_eq('still pending after refusals', format($$select status from public.dev_change_proposals where id = %L$$, :'p1'), 'pending');
select t.q_eq('correct hash approves', format($$select public.approve_proposal(%L, %L) ->> 'ok'$$, :'p1', :'sha1'), 'true');
select t.q_eq('second approval is refused (single use)', format($$select public.approve_proposal(%L, %L) ->> 'reason'$$, :'p1', :'sha1'), 'not_pending');
select t.q_eq('approved_by recorded', format($$select approved_by = t.u(1) and approved_at is not null from public.dev_change_proposals where id = %L$$, :'p1'), 'true');
select t.q_eq('reject after approve is refused', format($$select public.reject_proposal(%L) ->> 'reason'$$, :'p1'), 'not_pending');

-- outcome only once, only from approved
select t.throws('pending proposal cannot get a commit outcome',
  format($$select public.record_proposal_outcome(%L, 'committed', repeat('c', 40), null, null, null)$$, :'p2'), 'proposal is not awaiting a commit outcome');
select t.q_eq('outcome recorded', format($$select public.record_proposal_outcome(%L, 'committed', repeat('c', 40), 'https://github.com/o/r/commit/x', null, 'unverified') ->> 'ok'$$, :'p1'), 'true');
select t.throws('outcome cannot be recorded twice',
  format($$select public.record_proposal_outcome(%L, 'committed', repeat('d', 40), null, null, null)$$, :'p1'), 'proposal is not awaiting a commit outcome');
select public.set_proposal_deploy_state(:'p1', 'ready', 'https://example.netlify.app');
select t.q_eq('deploy state stored for committed proposal', format($$select deploy_state from public.dev_change_proposals where id = %L$$, :'p1'), 'ready');

-- rejection is final
select t.q_eq('reject pending', format($$select public.reject_proposal(%L) ->> 'ok'$$, :'p2'), 'true');
select t.q_eq('approve after reject refused', format($$select public.approve_proposal(%L, %L) ->> 'reason'$$, :'p2', :'sha2'), 'not_pending');
select t.q_eq('rejected stays rejected', format($$select status from public.dev_change_proposals where id = %L$$, :'p2'), 'rejected');

-- expiry
select (public.create_dev_proposal(null, :'canon2') ->> 'id') as p3 \gset
select t.as_admin();
update public.dev_change_proposals set expires_at = now() - interval '1 second' where id = :'p3';
select t.as_user(t.u(1));
select t.q_eq('expired proposal refused', format($$select public.approve_proposal(%L, %L) ->> 'reason'$$, :'p3', :'sha2'), 'expired');
select t.q_eq('expired proposal marked expired', format($$select status from public.dev_change_proposals where id = %L$$, :'p3'), 'expired');

-- tampered stored payload (e.g. by a privileged mistake) can never be approved
select (public.create_dev_proposal(null, :'canon2') ->> 'id') as p4 \gset
select t.as_admin();
update public.dev_change_proposals set canonical_payload = replace(canonical_payload, '# Hi', '# Evil') where id = :'p4';
select t.as_user(t.u(1));
select t.q_eq('payload changed after hashing -> refused', format($$select public.approve_proposal(%L, %L) ->> 'reason'$$, :'p4', :'sha2'), 'hash_mismatch');

-- usage + budget
select public.ai_spend_today('dev') as spend_before \gset
select t.record_usage('dev', null, 'ui-designer-apple-liquid-glass', 'claude-sonnet-5-5', 1000, 200, 4000);
select t.q_eq('dev spend today grows by the recorded cost', format($$select (public.ai_spend_today('dev') - %s)::text$$, :'spend_before'), '4000');
select t.q_eq('usage row is agent_kind dev without organization', $$select count(*)::text from public.ai_usage where agent_kind = 'dev' and organization_id is null and user_id = t.u(1)$$, '1');

-- ---------------------------------------------------------------- non-admin sees nothing
select t.as_user(t.u(2));
select t.q_eq('plain user sees 0 proposals', 'select count(*)::text from public.dev_change_proposals', '0');
select t.q_eq('plain user sees 0 conversations', 'select count(*)::text from public.dev_agent_conversations', '0');
select t.q_eq('plain user sees 0 messages', 'select count(*)::text from public.dev_agent_messages', '0');
select t.q_eq('plain user sees 0 dev usage rows', $$select count(*)::text from public.ai_usage where agent_kind = 'dev'$$, '0');
select t.throws('plain user cannot approve', format('select public.approve_proposal(%L, %L)', :'p1', :'sha1'), 'super_admin required');
select t.throws('plain user cannot reject', format('select public.reject_proposal(%L)', :'p1'), 'super_admin required');

-- ---------------------------------------------------------------- audit + separation from hotel data
select t.as_admin();
select t.q_eq('audit rows for created/approved/committed/rejected/expired',
  format($$select count(distinct action)::text from public.audit_logs where entity_id in (%L, %L, %L) and action in
    ('dev_proposal.created','dev_proposal.approved','dev_proposal.committed','dev_proposal.rejected','dev_proposal.expired')$$, :'p1', :'p2', :'p3'), '5');
select t.q_eq('no dev console function mentions a hotel table',
  $$select count(*)::text from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname in ('public','private') and (p.proname like 'dev\_%' or p.proname in ('approve_proposal','reject_proposal','record_proposal_outcome','set_proposal_deploy_state','record_ai_usage_signed','create_dev_proposal'))
      and p.prosrc ~* '\m(guests|reservations|rooms|room_types|properties|organizations|organization_members|folios|payments)\M'$$, '0');
rollback;
