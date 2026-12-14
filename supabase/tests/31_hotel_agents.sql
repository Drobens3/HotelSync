-- Hotel agent runtime tables and RPCs: conversations, messages, proposals (hash-bound single-use approval),
-- visibility, and signed AI usage recording (ADR-015).
begin;
\i _helpers.sql
select t.set_signing_secret();
\i _fixture_ops.sql
select t.mk_user(t.u(9), 'super@example.test');
update public.profiles set platform_role = 'super_admin' where id = t.u(9);

-- ---- conversations
select t.as_user(t.u(2));  -- front_desk of org A
create temp table ctx (k text primary key, v text);
grant all on ctx to public;
insert into ctx values ('conv', public.create_hotel_agent_conversation(t.u(100), t.u(101), 'front-desk')::text);
select t.ok('front_desk can create a conversation', (select v from ctx where k = 'conv') is not null);
select t.throws('conversation for a property of another org is refused', $$select public.create_hotel_agent_conversation(t.u(100), t.u(201), 'front-desk')$$, 'property not found');
select t.throws('invalid agent id refused', $$select public.create_hotel_agent_conversation(t.u(100), t.u(101), 'Front Desk;')$$, 'invalid input');
select t.as_user(t.u(7));  -- owner of org B
select t.throws('cross-tenant conversation refused (same error as a missing property)', $$select public.create_hotel_agent_conversation(t.u(100), t.u(101), 'front-desk')$$, 'property not found');
select t.as_anon();
select t.throws('anon cannot create conversations', $$select public.create_hotel_agent_conversation(t.u(100), t.u(101), 'front-desk')$$, 'permission denied%');

-- ---- messages
select t.as_user(t.u(2));
select t.ok('creator can add messages', public.add_hotel_agent_message((select v::uuid from ctx where k = 'conv'), 'user', '{"text":"hi"}') is not null);
select public.add_hotel_agent_message((select v::uuid from ctx where k = 'conv'), 'tool', '{"name":"find_guest","result":"Jane Doe"}', true);
select t.throws('bad role refused', $$select public.add_hotel_agent_message((select v::uuid from ctx where k = 'conv'), 'system', '{}')$$, 'invalid input');
select t.as_user(t.u(5));  -- manager: not the creator
select t.throws('another member cannot add messages to someone else''s conversation', $$select public.add_hotel_agent_message((select v::uuid from ctx where k = 'conv'), 'user', '{}')$$, 'conversation not found');

-- ---- proposals: creation rules
select t.as_user(t.u(2));
insert into ctx values ('p1', (public.create_hotel_proposal((select v::uuid from ctx where k = 'conv'), 'check_in',
  jsonb_build_object('reservation_id', t.u(900)), 'Check in reservation'))->>'id');
select t.ok('front_desk can propose check_in', (select v from ctx where k = 'p1') is not null);
select t.q_eq('proposal is pending with a 64-hex hash', $$select (status = 'pending' and args_sha256 ~ '^[0-9a-f]{64}$')::text from public.hotel_agent_proposals where id = (select v::uuid from ctx where k = 'p1')$$, 'true');
select t.q_eq('proposal expires in about 15 minutes', $$select (expires_at > now() + interval '14 minutes' and expires_at <= now() + interval '15 minutes')::text from public.hotel_agent_proposals where id = (select v::uuid from ctx where k = 'p1')$$, 'true');
select t.throws('adjust_folio can never be proposed', $$select public.create_hotel_proposal((select v::uuid from ctx where k = 'conv'), 'adjust_folio', '{"amount_minor":-100}', 'x')$$, 'tool cannot be proposed by an agent');
select t.throws('record_refund can never be proposed', $$select public.create_hotel_proposal((select v::uuid from ctx where k = 'conv'), 'record_refund', '{}', 'x')$$, 'tool cannot be proposed by an agent');
select t.throws('read tools are not proposals', $$select public.create_hotel_proposal((select v::uuid from ctx where k = 'conv'), 'get_folio', '{}', 'x')$$, 'tool cannot be proposed by an agent');
select t.throws('non-object args refused', $$select public.create_hotel_proposal((select v::uuid from ctx where k = 'conv'), 'check_in', '[1]', 'x')$$, 'invalid input');
select t.throws('empty summary refused', $$select public.create_hotel_proposal((select v::uuid from ctx where k = 'conv'), 'check_in', '{}', '')$$, 'invalid input');
select t.as_user(t.u(5));
select t.throws('only the conversation creator can add proposals', $$select public.create_hotel_proposal((select v::uuid from ctx where k = 'conv'), 'check_in', '{}', 'x')$$, 'conversation not found');
select t.as_user(t.u(4));  -- housekeeping
insert into ctx values ('hkconv', public.create_hotel_agent_conversation(t.u(100), t.u(101), 'housekeeping')::text);
select t.throws('housekeeping cannot propose a front desk tool', $$select public.create_hotel_proposal((select v::uuid from ctx where k = 'hkconv'), 'check_in', '{}', 'x')$$, 'insufficient privileges');
insert into ctx values ('p_hk', (public.create_hotel_proposal((select v::uuid from ctx where k = 'hkconv'), 'complete_housekeeping_task', jsonb_build_object('task_id', t.u(901)), 'Complete task'))->>'id');
select t.ok('housekeeping can propose complete_housekeeping_task', (select v from ctx where k = 'p_hk') is not null);

-- ---- hash is computed by the database: same input -> same hash, different args -> different hash
select t.as_user(t.u(2));
insert into ctx values ('p1b', (public.create_hotel_proposal((select v::uuid from ctx where k = 'conv'), 'check_in',
  jsonb_build_object('reservation_id', t.u(900)), 'again'))->>'id');
insert into ctx values ('p2', (public.create_hotel_proposal((select v::uuid from ctx where k = 'conv'), 'check_in',
  jsonb_build_object('reservation_id', t.u(901)), 'other'))->>'id');
select t.ok('identical args hash identically', (select count(distinct args_sha256) from public.hotel_agent_proposals where id in ((select v::uuid from ctx where k = 'p1'), (select v::uuid from ctx where k = 'p1b'))) = 1);
select t.ok('different args hash differently', (select count(distinct args_sha256) from public.hotel_agent_proposals where id in ((select v::uuid from ctx where k = 'p1'), (select v::uuid from ctx where k = 'p2'))) = 2);
insert into ctx values ('sha1', (select args_sha256 from public.hotel_agent_proposals where id = (select v::uuid from ctx where k = 'p1')));

-- ---- approval
select t.as_user(t.u(3));  -- viewer
select t.throws('viewer cannot approve', $$select public.approve_hotel_proposal((select v::uuid from ctx where k = 'p1'), (select v from ctx where k = 'sha1'))$$, 'insufficient privileges');
select t.as_user(t.u(4));  -- housekeeping
select t.throws('housekeeping cannot approve a front desk tool', $$select public.approve_hotel_proposal((select v::uuid from ctx where k = 'p1'), (select v from ctx where k = 'sha1'))$$, 'insufficient privileges');
select t.as_user(t.u(7));
select t.throws('other tenant cannot approve (not found)', $$select public.approve_hotel_proposal((select v::uuid from ctx where k = 'p1'), (select v from ctx where k = 'sha1'))$$, 'proposal not found');
select t.as_user(t.u(2));
select t.throws('wrong sha refused', $$select public.approve_hotel_proposal((select v::uuid from ctx where k = 'p1'), repeat('0', 64))$$, 'approval does not match the proposal');
select t.throws('malformed sha refused', $$select public.approve_hotel_proposal((select v::uuid from ctx where k = 'p1'), 'abc')$$, 'approval does not match the proposal');
select t.q_eq('refused attempts do not consume the proposal', $$select status from public.hotel_agent_proposals where id = (select v::uuid from ctx where k = 'p1')$$, 'pending');
select t.throws('the hash of ANOTHER proposal is refused', $$select public.approve_hotel_proposal((select v::uuid from ctx where k = 'p1'), (select args_sha256 from public.hotel_agent_proposals where id = (select v::uuid from ctx where k = 'p2')))$$, 'approval does not match the proposal');
select t.ok('correct sha approves', (public.approve_hotel_proposal((select v::uuid from ctx where k = 'p1'), (select v from ctx where k = 'sha1')))->>'status' = 'approved');
select t.throws('second approval is refused (single use)', $$select public.approve_hotel_proposal((select v::uuid from ctx where k = 'p1'), (select v from ctx where k = 'sha1'))$$, 'proposal is not pending');
select t.as_user(t.u(5));
select t.throws('a different approver cannot approve it again either', $$select public.approve_hotel_proposal((select v::uuid from ctx where k = 'p1'), (select v from ctx where k = 'sha1'))$$, 'proposal is not pending');
select t.throws('only the approver may record the result', $$select public.mark_hotel_proposal_result((select v::uuid from ctx where k = 'p1'), 'executed')$$, 'insufficient privileges');
select t.as_user(t.u(2));
select t.throws('invalid result status refused', $$select public.mark_hotel_proposal_result((select v::uuid from ctx where k = 'p1'), 'approved')$$, 'invalid input');
select t.throws('cannot mark a pending proposal', $$select public.mark_hotel_proposal_result((select v::uuid from ctx where k = 'p2'), 'executed')$$, 'insufficient privileges');
select t.ok('approver marks executed', (public.mark_hotel_proposal_result((select v::uuid from ctx where k = 'p1'), 'executed', '{"ok":true}'))->>'status' = 'executed');
select t.throws('result cannot be changed twice', $$select public.mark_hotel_proposal_result((select v::uuid from ctx where k = 'p1'), 'failed')$$, 'proposal is not approved');

-- ---- reject
select t.ok('creator may reject own pending proposal', (public.reject_hotel_proposal((select v::uuid from ctx where k = 'p1b')))->>'status' = 'rejected');
select t.throws('rejected proposal cannot be approved', $$select public.approve_hotel_proposal((select v::uuid from ctx where k = 'p1b'), (select args_sha256 from public.hotel_agent_proposals where id = (select v::uuid from ctx where k = 'p1b')))$$, 'proposal is not pending');
select t.throws('rejected proposal cannot be rejected again', $$select public.reject_hotel_proposal((select v::uuid from ctx where k = 'p1b'))$$, 'proposal is not pending');
select t.as_user(t.u(3));
select t.throws('viewer cannot reject', $$select public.reject_hotel_proposal((select v::uuid from ctx where k = 'p2'))$$, 'insufficient privileges');

-- ---- expiry
select t.as_admin();
update public.hotel_agent_proposals set expires_at = now() - interval '1 second' where id = (select v::uuid from ctx where k = 'p2');
select t.as_user(t.u(2));
select t.throws('expired proposal cannot be approved', $$select public.approve_hotel_proposal((select v::uuid from ctx where k = 'p2'), (select args_sha256 from public.hotel_agent_proposals where id = (select v::uuid from ctx where k = 'p2')))$$, 'proposal has expired');
select t.eq('expire RPC records the expired state', public.expire_hotel_proposal((select v::uuid from ctx where k = 'p2')), 'expired');
select t.q_eq('status is expired', $$select status from public.hotel_agent_proposals where id = (select v::uuid from ctx where k = 'p2')$$, 'expired');
select t.eq('expire RPC leaves a live proposal alone', public.expire_hotel_proposal((select v::uuid from ctx where k = 'p1')), 'executed');

-- ---- money tool: front_desk may propose record_payment but only owner/manager/accountant approve it
insert into ctx values ('pp', (public.create_hotel_proposal((select v::uuid from ctx where k = 'conv'), 'record_payment',
  jsonb_build_object('folio_id', t.u(902), 'amount_minor', 5000, 'method', 'cash'), 'Record payment'))->>'id');
insert into ctx values ('shapp', (select args_sha256 from public.hotel_agent_proposals where id = (select v::uuid from ctx where k = 'pp')));
select t.throws('front_desk cannot approve record_payment', $$select public.approve_hotel_proposal((select v::uuid from ctx where k = 'pp'), (select v from ctx where k = 'shapp'))$$, 'insufficient privileges');
select t.as_user(t.u(6));
select t.ok('accountant can approve record_payment', (public.approve_hotel_proposal((select v::uuid from ctx where k = 'pp'), (select v from ctx where k = 'shapp')))->>'status' = 'approved');

-- ---- visibility and direct writes
select t.as_user(t.u(2));
select t.q_eq('creator sees own conversation', 'select count(*)::text from public.hotel_agent_conversations', '1');
select t.q_eq('front_desk sees its 4 proposals plus the housekeeping one it may approve', 'select count(*)::text from public.hotel_agent_proposals', '5');
select t.q_eq('creator (front_desk, PII role) sees PII message', 'select count(*)::text from public.hotel_agent_messages where contains_pii', '1');
select t.throws('no direct insert on conversations', $$insert into public.hotel_agent_conversations (organization_id, property_id, agent_id, created_by) values (t.u(100), t.u(101), 'front-desk', t.u(2))$$, 'permission denied%');
select t.throws('no direct insert on proposals', $$insert into public.hotel_agent_proposals (organization_id, property_id, conversation_id, agent_id, tool, args, args_sha256, summary, created_by) values (t.u(100), t.u(101), (select v::uuid from ctx where k = 'conv'), 'x', 'check_in', '{}', repeat('a', 64), 's', t.u(2))$$, 'permission denied%');
select t.throws('no direct update on proposals', $$update public.hotel_agent_proposals set status = 'approved'$$, 'permission denied%');
select t.throws('no direct delete on proposals', $$delete from public.hotel_agent_proposals$$, 'permission denied%');
select t.throws('no direct insert on messages', $$insert into public.hotel_agent_messages (conversation_id, organization_id, role, content) values ((select v::uuid from ctx where k = 'conv'), t.u(100), 'user', '{}')$$, 'permission denied%');
select t.as_user(t.u(5));  -- manager sees everything in org A
select t.q_eq('manager sees all org conversations (2)', 'select count(*)::text from public.hotel_agent_conversations', '2');
select t.q_eq('manager sees all org proposals (5)', 'select count(*)::text from public.hotel_agent_proposals', '5');
select t.as_user(t.u(3));  -- viewer: not creator, not approver
select t.q_eq('viewer sees no conversations', 'select count(*)::text from public.hotel_agent_conversations', '0');
select t.q_eq('viewer sees no proposals', 'select count(*)::text from public.hotel_agent_proposals', '0');
select t.q_eq('viewer sees no messages', 'select count(*)::text from public.hotel_agent_messages', '0');
select t.as_user(t.u(4));  -- housekeeping sees only its own, plus approver-role proposals
select t.q_eq('housekeeping sees own conversation only', 'select count(*)::text from public.hotel_agent_conversations', '1');
select t.q_eq('housekeeping sees only proposals it created or may approve (its own task proposal)', 'select count(*)::text from public.hotel_agent_proposals', '1');
select t.as_user(t.u(6));  -- accountant: approver of record_payment/post_charge only
select t.q_eq('accountant sees conversations: none (not creator, not manager)', 'select count(*)::text from public.hotel_agent_conversations', '0');
select t.q_eq('accountant sees the payment proposal it may approve', 'select count(*)::text from public.hotel_agent_proposals', '1');
select t.as_user(t.u(7));
select t.q_eq('other org sees nothing (conversations)', 'select count(*)::text from public.hotel_agent_conversations', '0');
select t.q_eq('other org sees nothing (proposals)', 'select count(*)::text from public.hotel_agent_proposals', '0');
select t.q_eq('other org sees nothing (messages)', 'select count(*)::text from public.hotel_agent_messages', '0');
select t.as_anon();
select t.throws('anon cannot read proposals', 'select * from public.hotel_agent_proposals', 'permission denied%');
select t.throws('anon cannot approve', $$select public.approve_hotel_proposal(t.u(1), repeat('a', 64))$$, 'permission denied%');

-- PII message hidden from a user who lost the PII role (ADR-014): demote creator to housekeeping
select t.as_admin();
update public.organization_members set role = 'housekeeping' where organization_id = t.u(100) and user_id = t.u(2);
select t.as_user(t.u(2));
select t.q_eq('creator demoted to housekeeping no longer sees the PII message', 'select count(*)::text from public.hotel_agent_messages where contains_pii', '0');
select t.q_eq('...but still sees the non-PII message', 'select count(*)::text from public.hotel_agent_messages', '1');
select t.as_admin();
update public.organization_members set role = 'front_desk' where organization_id = t.u(100) and user_id = t.u(2);

-- ---- audit trail
select t.q_eq('audit rows written for proposal lifecycle', $$select (count(*) >= 7)::text from public.audit_logs where action like 'hotel_agent.%'$$, 'true');
select t.q_eq('audit has an approval row with the hash and no args', $$select (details ? 'args_sha256' and not details ? 'args')::text from public.audit_logs where action = 'hotel_agent.proposal_approved' limit 1$$, 'true');
select t.as_user(t.u(2));
select public.record_hotel_agent_tool_call((select v::uuid from ctx where k = 'conv'), 'get_folio', repeat('b', 64), 'ok');
select t.throws('tool-call audit rejects odd status', $$select public.record_hotel_agent_tool_call((select v::uuid from ctx where k = 'conv'), 'get_folio', repeat('b', 64), 'weird')$$, 'invalid input');
select t.as_user(t.u(7));
select t.throws('tool-call audit refused for foreign conversation', $$select public.record_hotel_agent_tool_call((select v::uuid from ctx where k = 'conv'), 'get_folio', repeat('b', 64), 'ok')$$, 'conversation not found');

-- ---- ADR-015 usage recording (now signed: public.record_ai_usage_signed, migration 20261219000001)
select t.as_user(t.u(2));
select t.ok('member records hotel usage', t.record_usage('hotel', t.u(100), 'front-desk', 'claude-sonnet-5-5', 100, 20, 400) is not null);
select t.eq('spend reflects the recorded usage', public.ai_spend_today('hotel', t.u(100))::text, '400');
select t.q_eq('usage row carries auth.uid() as user', $$select (user_id = t.u(2))::text from public.ai_usage limit 1$$, 'true');
select t.throws('negative cost refused', $$select t.record_usage('hotel', t.u(100), 'a', 'm', 1, 1, -1)$$, 'invalid usage record');
select t.throws('negative tokens refused', $$select t.record_usage('hotel', t.u(100), 'a', 'm', -1, 1, 1)$$, 'invalid usage record');
select t.throws('absurd cost refused', $$select t.record_usage('hotel', t.u(100), 'a', 'm', 1, 1, 100000001)$$, 'invalid usage record');
select t.throws('bad kind refused', $$select t.record_usage('robot', t.u(100), 'a', 'm', 1, 1, 1)$$, 'invalid agent kind');
select t.throws('hotel usage needs an org', $$select t.record_usage('hotel', null, 'a', 'm', 1, 1, 1)$$, 'organization is required for hotel agents');
select t.throws('non-member cannot record usage for an org', $$select t.record_usage('hotel', t.u(200), 'a', 'm', 1, 1, 1)$$, 'organization not found');
select t.throws('dev usage requires super_admin', $$select t.record_usage('dev', null, 'a', 'm', 1, 1, 1)$$, 'insufficient privileges');
select t.throws('private.record_ai_usage still unreachable', $$select private.record_ai_usage(t.u(100), null, 'hotel', 'a', 'm', 1, 1, 1)$$, 'permission denied%');
select t.as_user(t.u(9));
select t.ok('super_admin records dev usage', t.record_usage('dev', null, 'database-engineer', 'claude-sonnet-5-5', 10, 10, 50) is not null);
select t.throws('dev usage must not carry an org', $$select t.record_usage('dev', t.u(100), 'a', 'm', 1, 1, 1)$$, 'invalid usage record');
select t.as_anon();
select t.throws('anon cannot record usage', $$select t.record_usage('hotel', t.u(100), 'a', 'm', 1, 1, 1)$$, 'permission denied%');
rollback;
