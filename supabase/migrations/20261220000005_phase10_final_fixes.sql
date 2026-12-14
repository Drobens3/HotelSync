-- HotelSync Phase 10 / migration 20261220000005: final fixes after Vera's second re-review of 20261220000004 (R1, R2, I-1).
-- Author: Alex (full-stack-engineer, runtime instance). Review required: Vera (security), Quinn (QA).
-- Applied migrations are NOT edited. Functions are re-created with create or replace.
--   R1  card numbers written as JSON numbers (4111111111111111 or [4111,1111,1111,1111]) are refused: the walker now also
--       checks numbers, and create_hotel_proposal checks the whole document text AND the walk AND the summary
--   R2  under the reserved hotel-proposal key every field the executing call passes must equal the stored argument
--       (folio postings: description and reference; stock: note); an absent argument means the call value must be empty
--   I-1 an upper-case hex UUID anywhere in the arguments (nested, in an array, in braces, in a urn form, inside free text)
--       is refused, not only a top-level string that is exactly a UUID
-- Known limits: an array of separate short strings such as ["4111","1111","1111","1111"] is not detected; digits split by
-- letters are not detected; a pasted upper-case UUID inside a note is refused too (accepted: lower-case it first).

-- ================================================================== R1. the walker also checks numbers
create or replace function private.jsonb_has_card_text(p jsonb) returns boolean
language sql immutable parallel safe set search_path = '' as $$
  with recursive w(v, k) as (
    select p, null::text
    union all
    select c.v, c.k
    from w,
         lateral (select e.value as v, e.key as k
                  from jsonb_each(case when jsonb_typeof(w.v) = 'object' then w.v else '{}'::jsonb end) e
                  union all
                  select a.value, null::text
                  from jsonb_array_elements(case when jsonb_typeof(w.v) = 'array' then w.v else '[]'::jsonb end) a) c
  )
  select coalesce(bool_or(private.looks_like_card_number(w.k)
                          or (jsonb_typeof(w.v) in ('string', 'number') and private.looks_like_card_number(w.v #>> '{}'))), false)
  from w;
$$;
revoke all on function private.jsonb_has_card_text(jsonb) from public, anon, authenticated;

-- ================================================================== R1 + I-1. create_hotel_proposal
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
  -- both checks stay: the document text sees digit runs across numbers and arrays, the walk sees real string text
  if private.looks_like_card_number(p_args::text) or private.jsonb_has_card_text(p_args)
     or private.looks_like_card_number(p_summary) then
    raise exception 'text fields must not contain card numbers' using errcode = '22023';
  end if;
  -- any upper-case spelling of a UUID, wherever it sits in the document text
  if exists (select 1 from regexp_matches(p_args::text, '[0-9A-Fa-f]{8}-[0-9A-Fa-f]{4}-[0-9A-Fa-f]{4}-[0-9A-Fa-f]{4}-[0-9A-Fa-f]{12}', 'g') m(a)
             where m.a[1] ~ '[A-F]') then
    raise exception 'ids must be lower-case UUIDs' using errcode = '22023';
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

-- ================================================================== R2. strict reserved key
-- Same signature as 20261220000004 (the parameter keeps its name p_if_present). For every key in p_if_present the
-- call value must equal the stored argument after btrim, with an empty string counted as null on both sides. An argument
-- the proposal does not carry is null, so a call that passes a value for it is refused. The runtime omits absent
-- arguments (buildRpcParams) and passes present ones as validated, so a normal approved execution matches exactly.
create or replace function private.assert_hotel_proposal_key(p_key text, p_org uuid, p_tool text, p_match jsonb,
                                                             p_if_present jsonb default '{}'::jsonb)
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
     or substr(p_key, 16) !~ private.uuid_pattern()
     or p_tool is null then
    raise exception 'idempotency key is reserved for approved agent proposals' using errcode = '22023';
  end if;
  select * into r from public.hotel_agent_proposals where id = substr(p_key, 16)::uuid;
  if not found or r.organization_id <> p_org or r.tool <> p_tool or r.status not in ('approved', 'executed')
     or r.decided_by is distinct from v_uid or not (r.args @> p_match)
     or exists (select 1 from jsonb_each(coalesce(p_if_present, '{}'::jsonb)) o
                where nullif(btrim(r.args ->> o.key), '') is distinct from nullif(btrim(o.value #>> '{}'), '')) then
    raise exception 'idempotency key is reserved for approved agent proposals' using errcode = '22023';
  end if;
end $$;
revoke all on function private.assert_hotel_proposal_key(text, uuid, text, jsonb, jsonb) from public, anon, authenticated;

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
      || jsonb_strip_nulls(jsonb_build_object('method', p_method, 'category', nullif(p_category, 'payment'))),
    -- the payment description is server text (Payment, method) and not an agent field: only a charge compares it
    jsonb_build_object('reference', p_reference)
      || (select coalesce(jsonb_object_agg('description', btrim(p_description)), '{}'::jsonb) where p_type = 'charge'));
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
  if p_unit_cost_minor is not null and p_key is not null and lower(left(p_key, 15)) = 'hotel-proposal:' then
    raise exception 'idempotency key is reserved for approved agent proposals' using errcode = '22023';
  end if;
  perform private.assert_hotel_proposal_key(p_key, it.organization_id, 'record_inventory_movement',
    jsonb_build_object('item_id', it.id, 'delta', p_delta, 'reason', p_reason),
    jsonb_build_object('note', v_note));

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
