-- HotelSync Phase 10 / migration 20261220000003: fixes for Vera's Phase 10 review (L1-L4).
-- Author: Alex (full-stack-engineer, runtime instance). Review required: Vera (security), Quinn (QA).
-- Applied migrations are NOT edited. Functions are re-created with create or replace; every body below is the
-- previous body plus the change named in its header.
--   L1  approval is argument-aware (who may approve = tool approver map, narrowed by what the RPC accepts for those args)
--   L2  the idempotency key prefix used by approved proposals is reserved
--   L3  private.looks_like_card_number detects separated numbers of 13 to 19 digits (Luhn for 13 to 15) and CVV patterns
--   L4  create_hotel_proposal refuses card-like text in the arguments and the summary

-- ================================================================== L3. card number detection
-- Luhn check on the digits of a text (non-digits are ignored). Positions are counted from the right; every second digit
-- is doubled and its digits are summed (for a digit d, doubling gives (2d / 10) + (2d mod 10); for a single weight m = 1
-- the same formula returns d itself).
create or replace function private.luhn_valid(p text) returns boolean
language sql immutable parallel safe set search_path = '' as $$
  select coalesce(sum(((d * m) / 10) + ((d * m) % 10)) % 10 = 0, false)
  from (
    select substr(x.digits, n.i, 1)::int as d,
           1 + (((length(x.digits) - n.i + 1) % 2) = 0)::int as m
    from (select regexp_replace(coalesce(p, ''), '[^0-9]', '', 'g') as digits) x,
         lateral generate_series(1, length(x.digits)) as n(i)
  ) s;
$$;
revoke all on function private.luhn_valid(text) from public, anon, authenticated;

-- True when the text could contain a payment card number or a card security code. HotelSync never stores either.
--   * UUIDs (also all-digit test ids) and ISO date-times with a time part are ignored first (they are not card numbers).
--   * A run of 13 to 19 digits whose digits are separated by at most 3 characters that are neither digits nor letters
--     (spaces, several spaces, dots, slashes, dashes, commas ...) is a candidate. 16 or more digits are always refused.
--     13 to 15 digits are refused only when the Luhn check passes, because phone numbers have 7 to 15 digits
--     (every real 13, 14 or 15 digit card number passes Luhn).
--   * cvv, cvc, csc, cvn, cid, security code or verification code/value/number followed within 15 non-digit characters
--     by 3 or 4 digits.
-- Known limits: digits split by letters are not detected; a 13 to 15 digit number that passes Luhn by chance is refused.
create or replace function private.looks_like_card_number(p text) returns boolean
language sql immutable parallel safe set search_path = '' as $$
  select
    exists (
      select 1
      from (
        select regexp_replace(
                 regexp_replace(coalesce(p, ''),
                   '(?<![0-9a-f])[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}(?![0-9a-f])', ' ', 'gi'),
                 '(?<![0-9])[0-9]{4}-[0-9]{2}-[0-9]{2}[T ][0-9]{2}:[0-9]{2}(:[0-9]{2}([.][0-9]+)?)?(Z|[+-][0-9]{2}(:?[0-9]{2})?)?(?![0-9])', ' ', 'gi') as t
      ) c,
      regexp_matches(c.t, '(?:[0-9][^0-9A-Za-z]{0,3}){12,18}[0-9]', 'g') as m(a)
      where length(regexp_replace(m.a[1], '[^0-9]', '', 'g')) >= 16 or private.luhn_valid(m.a[1])
    )
    or coalesce(p, '') ~* '\m(cvv2?|cvc2?|csc|cvn|cid|security code|verification (code|value|number))\M[^0-9]{0,15}[0-9]{3,4}(?![0-9])';
$$;
revoke all on function private.looks_like_card_number(text) from public, anon, authenticated;

-- ================================================================== L1. argument-aware approvers
-- Pure: the roles that may approve THIS proposal, from the tool and its arguments only.
-- effective approvers = the tool approver map, minus the roles the executing RPC refuses for these arguments:
--   update_room_status        housekeeping only for status clean or inspected (the RPC allows it only dirty to clean and
--                             clean to inspected; out_of_order, out_of_service and available are refused for it)
--   record_inventory_movement housekeeping only for reason usage (the RPC refuses every other reason; the agent never
--                             passes a unit cost)
-- Row-dependent rules live in private.hotel_proposal_row_ok.
create function private.hotel_tool_approvers_for(p_tool text, p_args jsonb) returns text[]
language sql immutable parallel safe set search_path = '' as $$
  select coalesce(array(
    select u.r
    from unnest(coalesce(private.hotel_tool_approvers(p_tool), array[]::text[])) with ordinality as u(r, ord)
    where not (u.r = 'housekeeping' and p_tool = 'update_room_status'
               and coalesce(p_args ->> 'status', '') not in ('clean', 'inspected'))
      and not (u.r = 'housekeeping' and p_tool = 'record_inventory_movement'
               and coalesce(p_args ->> 'reason', '') <> 'usage')
    order by u.ord), array[]::text[]);
$$;
revoke all on function private.hotel_tool_approvers_for(text, jsonb) from public, anon;
grant execute on function private.hotel_tool_approvers_for(text, jsonb) to authenticated;

-- Row-dependent rules of the executing RPC, checked for one user and role (no client EXECUTE: it reveals row ownership).
--   update_work_order_status  front_desk and housekeeping: only a work order assigned to or reported by that user
--   update_room_status        housekeeping: only dirty to clean or clean to inspected on the room's current status
-- The RPC checks both again when it runs, so a change between approval and execution is still refused there.
create function private.hotel_proposal_row_ok(p_org uuid, p_tool text, p_args jsonb, p_uid uuid, p_role text)
returns boolean language sql stable security definer set search_path = '' as $$
  select
    (p_role not in ('front_desk', 'housekeeping') or p_tool <> 'update_work_order_status'
     or exists (select 1 from public.maintenance_work_orders w
                where w.organization_id = p_org and w.id::text = lower(coalesce(p_args ->> 'work_order_id', ''))
                  and (w.assigned_to = p_uid or w.reported_by = p_uid)))
    and
    (p_role <> 'housekeeping' or p_tool <> 'update_room_status'
     or exists (select 1 from public.rooms rm
                where rm.organization_id = p_org and rm.id::text = lower(coalesce(p_args ->> 'room_id', ''))
                  and ((rm.status = 'dirty' and p_args ->> 'status' = 'clean')
                    or (rm.status = 'clean' and p_args ->> 'status' = 'inspected'))));
$$;
revoke all on function private.hotel_proposal_row_ok(uuid, text, jsonb, uuid, text) from public, anon, authenticated;

-- Can the caller approve this exact proposal (tool + arguments)? Used by approve_hotel_proposal.
-- private.can_approve_hotel_tool (per tool) stays for visibility and for rejecting.
create function private.can_approve_hotel_proposal(p_org uuid, p_tool text, p_args jsonb) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.organization_members m
    where m.organization_id = p_org and m.user_id = (select auth.uid())
      and m.role = any (private.hotel_tool_approvers_for(p_tool, p_args))
      and private.hotel_proposal_row_ok(p_org, p_tool, p_args, m.user_id, m.role)
  );
$$;
revoke all on function private.can_approve_hotel_proposal(uuid, text, jsonb) from public, anon;
grant execute on function private.can_approve_hotel_proposal(uuid, text, jsonb) to authenticated;

-- Same body as 20261217000001 except the role check is argument-aware.
create or replace function private.approve_hotel_proposal_impl(p_id uuid, p_sha256 text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_uid uuid := private.require_auth(); r public.hotel_agent_proposals;
begin
  select * into r from public.hotel_agent_proposals where id = p_id for update;
  if not found or private.caller_role(r.organization_id) is null then
    raise exception 'proposal not found' using errcode = 'P0002';
  end if;
  if not private.can_approve_hotel_proposal(r.organization_id, r.tool, r.args) then
    raise exception 'insufficient privileges' using errcode = '42501';
  end if;
  if r.status <> 'pending' then
    raise exception 'proposal is not pending' using errcode = 'P0001';
  end if;
  if r.expires_at <= now() then
    raise exception 'proposal has expired' using errcode = 'P0001';
  end if;
  if p_sha256 is null or p_sha256 !~ '^[0-9a-f]{64}$' or p_sha256 <> r.args_sha256 then
    raise exception 'approval does not match the proposal' using errcode = 'P0001';
  end if;
  update public.hotel_agent_proposals set status = 'approved', decided_by = v_uid, decided_at = now()
  where id = r.id returning * into r;
  perform private.write_audit(r.organization_id, v_uid, 'hotel_agent.proposal_approved', 'hotel_agent_proposal', r.id,
    jsonb_build_object('agent_id', r.agent_id, 'tool', r.tool, 'args_sha256', r.args_sha256));
  return to_jsonb(r);
end $$;
revoke all on function private.approve_hotel_proposal_impl(uuid, text) from public, anon;
grant execute on function private.approve_hotel_proposal_impl(uuid, text) to authenticated;

-- ================================================================== L4. no card-like text in a proposal
-- Same body as 20261217000001 plus the card check on the arguments and the summary.
create or replace function private.create_hotel_proposal_impl(p_conversation uuid, p_tool text, p_args jsonb, p_summary text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := private.require_auth();
  c public.hotel_agent_conversations;
  v_role text;
  v_sha text;
  r public.hotel_agent_proposals;
begin
  select * into c from public.hotel_agent_conversations where id = p_conversation;
  if not found or c.created_by <> v_uid then
    raise exception 'conversation not found' using errcode = 'P0002';
  end if;
  v_role := private.caller_role(c.organization_id);
  if v_role is null then
    raise exception 'conversation not found' using errcode = 'P0002';
  end if;
  if p_tool is null or private.hotel_tool_roles(p_tool) is null then
    raise exception 'tool cannot be proposed by an agent' using errcode = '22023';
  end if;
  if not (v_role = any (private.hotel_tool_roles(p_tool))) then
    raise exception 'insufficient privileges' using errcode = '42501';
  end if;
  if p_args is null or jsonb_typeof(p_args) <> 'object' or octet_length(p_args::text) > 4000
     or p_summary is null or char_length(p_summary) not between 1 and 500 then
    raise exception 'invalid input' using errcode = '22023';
  end if;
  if private.looks_like_card_number(p_args::text) or private.looks_like_card_number(p_summary) then
    raise exception 'text fields must not contain card numbers' using errcode = '22023';
  end if;
  v_sha := encode(sha256(convert_to(jsonb_build_object(
      'tool', p_tool, 'organization_id', c.organization_id, 'property_id', c.property_id,
      'agent_id', c.agent_id, 'args', p_args)::text, 'UTF8')), 'hex');
  insert into public.hotel_agent_proposals (organization_id, property_id, conversation_id, agent_id, tool, args, args_sha256, summary, created_by)
  values (c.organization_id, c.property_id, c.id, c.agent_id, p_tool, p_args, v_sha, p_summary, v_uid)
  returning * into r;
  perform private.write_audit(r.organization_id, v_uid, 'hotel_agent.proposal_created', 'hotel_agent_proposal', r.id,
    jsonb_build_object('agent_id', r.agent_id, 'tool', r.tool, 'args_sha256', r.args_sha256, 'expires_at', r.expires_at));
  return to_jsonb(r);
end $$;
revoke all on function private.create_hotel_proposal_impl(uuid, text, jsonb, text) from public, anon;
grant execute on function private.create_hotel_proposal_impl(uuid, text, jsonb, text) to authenticated;

-- ================================================================== L2. reserved idempotency key prefix
-- The runtime uses the key  hotel-proposal:<proposal id>  for money and stock postings. Anyone who can see a pending
-- proposal knows that id, so a client could claim the key first (making the approved execution a replay of someone
-- else's posting, or a refusal). Design: a key with this prefix is accepted only for the approved execution of the
-- matching proposal. The check is one function, called by every RPC path that takes a client key and that an agent
-- tool can reach (post_entry for post_charge and record_payment, record_inventory_movement), and by refund and
-- adjustment postings too, where no proposal can ever match, so the prefix is simply refused there.
-- A key is accepted when ALL of these hold:
--   * the part after the prefix is a lower-case UUID (any other spelling is refused, never treated as a different key);
--   * a proposal with that id exists in the same organization, for the same tool;
--   * its status is approved or executed (executed = a replay of the same call returns the original result);
--   * the caller is the user who approved it (decided_by);
--   * the proposal arguments contain the values of this call (ids, amounts, reason ...), so an approval cannot be
--     used as a key for a different posting.
create function private.assert_hotel_proposal_key(p_key text, p_org uuid, p_tool text, p_match jsonb)
returns void language plpgsql stable security definer set search_path = '' as $$
declare
  v_uid uuid;
  r     public.hotel_agent_proposals;
begin
  if p_key is null or lower(left(p_key, 15)) <> 'hotel-proposal:' then
    return;
  end if;
  v_uid := private.require_auth();
  if left(p_key, 15) <> 'hotel-proposal:'
     or substr(p_key, 16) !~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
     or p_tool is null then
    raise exception 'idempotency key is reserved for approved agent proposals' using errcode = '22023';
  end if;
  select * into r from public.hotel_agent_proposals where id = substr(p_key, 16)::uuid;
  if not found or r.organization_id <> p_org or r.tool <> p_tool or r.status not in ('approved', 'executed')
     or r.decided_by is distinct from v_uid or not (r.args @> p_match) then
    raise exception 'idempotency key is reserved for approved agent proposals' using errcode = '22023';
  end if;
end $$;
revoke all on function private.assert_hotel_proposal_key(text, uuid, text, jsonb) from public, anon, authenticated;

-- Same body as 20261215000004 plus the key check (after the key length check, before the replay lookup).
create or replace function private.post_entry(
  p_folio_id uuid, p_type text, p_category text, p_amount bigint, p_description text, p_method text,
  p_reference text, p_reason text, p_key text, p_roles text[], p_allow_closed boolean, p_audit_action text)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  v_uid   uuid := private.require_auth();
  f       public.folios;
  v_id    uuid;
  v_old   public.folio_entries;
  v_bal   bigint;
  v_net   bigint;
begin
  select * into f from public.folios where id = p_folio_id for update;
  perform private.authorize(f.organization_id, p_roles, 'folio not found');

  if p_amount is null or p_amount = 0 or abs(p_amount) > 100000000 then
    raise exception 'amount must be between 1 and 100000000 minor units' using errcode = '22023';
  end if;
  if private.looks_like_card_number(p_description) or private.looks_like_card_number(p_reference)
     or private.looks_like_card_number(p_reason) then
    raise exception 'text fields must not contain card numbers' using errcode = '22023';
  end if;
  if p_key is not null and char_length(p_key) not between 1 and 100 then
    raise exception 'invalid idempotency key' using errcode = '22023';
  end if;
  perform private.assert_hotel_proposal_key(p_key, f.organization_id,
    jsonb_build_object('charge', 'post_charge', 'payment', 'record_payment') ->> p_type,
    jsonb_build_object('folio_id', f.id, 'amount_minor', abs(p_amount))
      || jsonb_strip_nulls(jsonb_build_object('method', p_method, 'category', nullif(p_category, 'payment'))));
  if p_reference is not null and char_length(p_reference) > 60 then
    raise exception 'reference is too long' using errcode = '22023';
  end if;
  if p_description is null or char_length(btrim(p_description)) not between 1 and 200 then
    raise exception 'description must be 1-200 characters' using errcode = '22023';
  end if;

  -- Idempotent replay: same key + same posting returns the original entry and writes nothing.
  if p_key is not null then
    select * into v_old from public.folio_entries e where e.property_id = f.property_id and e.idempotency_key = p_key;
    if found then
      if v_old.folio_id = f.id and v_old.entry_type = p_type and v_old.amount_minor = p_amount then
        return v_old.id;
      end if;
      raise exception 'idempotency key was already used for a different posting' using errcode = 'P0001';
    end if;
  end if;

  if f.status = 'closed' and not p_allow_closed then
    raise exception 'folio is closed' using errcode = 'P0001';
  end if;

  v_bal := private.folio_balance(f.id);
  if p_type = 'payment' and (-p_amount) > v_bal then
    raise exception 'payment exceeds the folio balance' using errcode = 'P0001';
  end if;
  if p_type = 'refund' then
    select coalesce(-sum(e.amount_minor), 0) into v_net from public.folio_entries e
     where e.folio_id = f.id and e.entry_type in ('payment','refund');
    if p_amount > v_net then
      raise exception 'refund exceeds the amount paid' using errcode = 'P0001';
    end if;
  end if;

  begin
    insert into public.folio_entries (organization_id, property_id, folio_id, entry_type, category, amount_minor,
                                      description, method, reference, reason, idempotency_key, posted_by)
    values (f.organization_id, f.property_id, f.id, p_type, p_category, p_amount, btrim(p_description),
            p_method, p_reference, btrim(p_reason), p_key, v_uid)
    returning id into v_id;
  exception when unique_violation then
    raise exception 'idempotency key was already used for a different posting' using errcode = 'P0001';
  end;

  perform private.write_audit(f.organization_id, v_uid, p_audit_action, 'folio_entry', v_id,
    jsonb_build_object('property_id', f.property_id, 'folio_id', f.id, 'entry_type', p_type, 'category', p_category,
                       'amount_minor', p_amount, 'method', p_method, 'reason', btrim(p_reason)));
  return v_id;
end $$;
revoke all on function private.post_entry(uuid, text, text, bigint, text, text, text, text, text, text[], boolean, text) from public, anon, authenticated;

-- Same body as 20261220000001 plus the key check (after the key length check, before the replay lookup).
create or replace function private.record_inventory_movement_impl(
  p_item_id uuid, p_delta int, p_reason text, p_note text, p_unit_cost_minor bigint, p_key text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_uid     uuid := private.require_auth();
  it        public.inventory_items;
  mv        public.inventory_movements;
  v_role    text;
  v_note    text := nullif(btrim(coalesce(p_note, '')), '');
  v_cur     char(3);
  v_on_hand bigint;
  v_id      uuid;
begin
  select * into it from public.inventory_items i where i.id = p_item_id for update;
  v_role := private.authorize(it.organization_id, array['owner','manager','housekeeping'], 'inventory item not found');
  if p_reason is null or p_reason not in ('receipt','usage','adjustment','waste','count') then
    raise exception 'invalid inventory reason' using errcode = '22023';
  end if;
  if v_role = 'housekeeping' and (p_reason <> 'usage' or p_unit_cost_minor is not null) then
    raise exception 'insufficient privileges' using errcode = '42501';
  end if;
  if p_delta is null or p_delta = 0 or abs(p_delta) > 1000000 then
    raise exception 'quantity must be a non-zero whole number up to 1000000' using errcode = '22023';
  end if;
  if (p_reason = 'receipt' and p_delta < 0) or (p_reason in ('usage','waste') and p_delta > 0) then
    raise exception 'quantity sign does not match the reason' using errcode = '22023';
  end if;
  if p_unit_cost_minor is not null and p_unit_cost_minor not between 0 and 100000000 then
    raise exception 'unit cost must be between 0 and 100000000 minor units' using errcode = '22023';
  end if;
  if v_note is not null and (char_length(v_note) > 200 or private.looks_like_card_number(v_note)) then
    raise exception 'invalid note' using errcode = '22023';
  end if;
  if p_key is not null and char_length(p_key) not between 1 and 100 then
    raise exception 'invalid idempotency key' using errcode = '22023';
  end if;
  perform private.assert_hotel_proposal_key(p_key, it.organization_id, 'record_inventory_movement',
    jsonb_build_object('item_id', it.id, 'delta', p_delta, 'reason', p_reason));

  -- Idempotency: a repeated key with the same item, quantity and reason returns the original movement.
  if p_key is not null then
    perform pg_advisory_xact_lock(hashtextextended('inventory-key:' || it.organization_id::text || ':' || p_key, 0));
    select * into mv from public.inventory_movements m
     where m.organization_id = it.organization_id and m.idempotency_key = p_key;
    if found then
      if mv.item_id = it.id and mv.delta = p_delta and mv.reason = p_reason then
        v_on_hand := private.inventory_on_hand(it.id);
        return jsonb_build_object('movement_id', mv.id, 'item_id', it.id, 'on_hand', v_on_hand,
          'below_reorder', (it.active and v_on_hand <= it.reorder_level), 'replayed', true);
      end if;
      raise exception 'idempotency key was already used for a different posting' using errcode = 'P0001';
    end if;
  end if;

  if not it.active then
    raise exception 'inventory item is inactive' using errcode = 'P0001';
  end if;
  v_on_hand := private.inventory_on_hand(it.id);
  if p_delta < 0 and v_on_hand + p_delta < 0
     and not (p_reason in ('count','adjustment') and v_role in ('owner','manager')) then
    raise exception 'insufficient stock' using errcode = 'P0001';
  end if;

  select p.currency into v_cur from public.properties p where p.id = it.property_id;
  begin
    insert into public.inventory_movements (organization_id, property_id, item_id, delta, reason, note,
                                            unit_cost_minor, currency, idempotency_key, created_by)
    values (it.organization_id, it.property_id, it.id, p_delta, p_reason, v_note, p_unit_cost_minor, v_cur, p_key, v_uid)
    returning id into v_id;
  exception when unique_violation then
    raise exception 'idempotency key was already used for a different posting' using errcode = 'P0001';
  end;
  v_on_hand := v_on_hand + p_delta;
  perform private.write_audit(it.organization_id, v_uid, 'inventory.movement_recorded', 'inventory_movement', v_id,
    jsonb_build_object('property_id', it.property_id, 'item_id', it.id, 'sku', it.sku, 'delta', p_delta,
                       'reason', p_reason, 'unit_cost_minor', p_unit_cost_minor, 'on_hand', v_on_hand));
  return jsonb_build_object('movement_id', v_id, 'item_id', it.id, 'on_hand', v_on_hand,
    'below_reorder', (it.active and v_on_hand <= it.reorder_level), 'replayed', false);
end $$;
revoke all on function private.record_inventory_movement_impl(uuid, int, text, text, bigint, text) from public, anon;
grant execute on function private.record_inventory_movement_impl(uuid, int, text, text, bigint, text) to authenticated;
