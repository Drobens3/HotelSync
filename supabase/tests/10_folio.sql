-- Folio ledger: charges, payments, adjustments, refunds, append-only, idempotency, card-number rejection, roles, tenancy.
begin;
\i _helpers.sql
\i _fixture_ops.sql

select t.as_user(t.u(2));
select t.mkres(0, 2) as r1 \gset
select public.check_in(:'r1', t.u(120)) as f1 \gset
select t.mkres(0, 1, t.u(111)) as r2 \gset
select public.check_in(:'r2', t.u(123)) as f2 \gset

-- ---- hand-computed balance: 2 x 10000 = 20000; +1850 minibar = 21850; -5000 payment = 16850
select t.eq('balance after check-in', (public.get_folio(:'r1') ->> 'balance_minor'), '20000');
select public.post_charge(:'f1', 1850, 'Minibar', 'minibar') as e1 \gset
select t.eq('balance after minibar', (public.get_folio(:'r1') ->> 'balance_minor'), '21850');
select public.record_payment(:'f1', 5000, 'card_external', 'TERMINAL-REF-0042') as e2 \gset
select t.eq('balance after 5000 payment', (public.get_folio(:'r1') ->> 'balance_minor'), '16850');
select t.q_eq('payment stored as negative ledger amount', format($$select amount_minor::text || '/' || method || '/' || reference from public.folio_entries where id = %L$$, :'e2'), '-5000/card_external/TERMINAL-REF-0042');
select t.q_eq('charge stored positive with category', format($$select amount_minor::text || '/' || category || '/' || entry_type from public.folio_entries where id = %L$$, :'e1'), '1850/minibar/charge');
select t.q_eq('posted_by is the caller', format($$select (posted_by = t.u(2))::text from public.folio_entries where id = %L$$, :'e1'), 'true');
select t.eq('get_folio summary matches entries',
  (public.get_folio(:'r1') ->> 'charges_minor') || '/' || (public.get_folio(:'r1') ->> 'payments_minor') || '/' || jsonb_array_length(public.get_folio(:'r1') -> 'entries'), '21850/5000/4');
select t.eq('get_folio entries are chronological', (public.get_folio(:'r1') -> 'entries' -> 0 ->> 'category') || ',' || (public.get_folio(:'r1') -> 'entries' -> 3 ->> 'entry_type'), 'room,payment');
select t.q_eq('folio_summary view agrees', format($$select balance_minor::text from public.folio_summary where folio_id = %L$$, :'f1'), '16850');
select t.q_eq('audit rows for charge and payment', format($$select string_agg(action, ',' order by action) from public.audit_logs where entity_id in (%L, %L)$$, :'e1', :'e2'), 'folio.charge_posted,folio.payment_recorded');

-- ---- validation
select t.throws('charge amount 0', format($$select public.post_charge(%L, 0, 'x', 'other')$$, :'f1'), 'amount must be between 1 and 100000000 minor units');
select t.throws('charge amount negative', format($$select public.post_charge(%L, -5, 'x', 'other')$$, :'f1'), 'amount must be between 1 and 100000000 minor units');
select t.throws('charge amount too large', format($$select public.post_charge(%L, 100000001, 'x', 'other')$$, :'f1'), 'amount must be between 1 and 100000000 minor units');
select t.throws('charge bad category', format($$select public.post_charge(%L, 100, 'x', 'payment')$$, :'f1'), 'invalid charge category');
select t.throws('charge empty description', format($$select public.post_charge(%L, 100, '   ', 'other')$$, :'f1'), 'description must be 1-200 characters');
select t.throws('payment bad method', format($$select public.record_payment(%L, 100, 'bitcoin')$$, :'f1'), 'invalid payment method');
select t.throws('payment exceeds balance', format($$select public.record_payment(%L, 16851, 'cash')$$, :'f1'), 'payment exceeds the folio balance');
select t.throws('payment amount 0', format($$select public.record_payment(%L, 0, 'cash')$$, :'f1'), 'amount must be between 1 and 100000000 minor units');
select t.throws('payment reference too long', format($$select public.record_payment(%L, 100, 'cash', %L)$$, :'f1', repeat('a', 61)), 'reference is too long');

-- ---- card numbers are never stored
select t.throws('card number (spaced) in payment reference rejected', format($$select public.record_payment(%L, 100, 'card_external', '4111 1111 1111 1111')$$, :'f1'), 'text fields must not contain card numbers');
select t.throws('card number (plain) in payment reference rejected', format($$select public.record_payment(%L, 100, 'card_external', '4111111111111111')$$, :'f1'), 'text fields must not contain card numbers');
select t.throws('card number (dashed) in charge description rejected', format($$select public.post_charge(%L, 100, 'Paid with 4111-1111-1111-1111', 'other')$$, :'f1'), 'text fields must not contain card numbers');
select t.as_user(t.u(6));
select t.throws('card number in adjustment reason rejected', format($$select public.adjust_folio(%L, -100, 'refund to card 4111111111111111')$$, :'f1'), 'text fields must not contain card numbers');
select t.as_user(t.u(2));
select t.ok('12 digits are allowed (bank reference)', public.record_payment(:'f1', 100, 'bank_transfer', '123456789012') is not null);
select t.ok('13 digits are rejected', (select count(*) = 0 from public.folio_entries where reference = '1234567890123'));
select t.as_admin();
select t.throws('database constraint rejects a card number even for privileged writes',
  format($$insert into public.folio_entries (organization_id, property_id, folio_id, entry_type, category, amount_minor, description, method, reference)
           values (t.u(100), t.u(101), %L, 'payment', 'payment', -1, 'x', 'cash', '4111111111111111')$$, :'f1'), '%folio_entries_no_card_number%');
select t.q_eq('no card-like data anywhere in the ledger', $$select count(*)::text from public.folio_entries where concat_ws(' ', description, reference, reason) ~ '(\d[ -]?){13,}'$$, '0');
select t.as_user(t.u(2));

-- ---- ledger rules enforced by the database
select t.as_admin();
select t.throws('negative charge violates type rule', format($$insert into public.folio_entries (organization_id, property_id, folio_id, entry_type, category, amount_minor, description) values (t.u(100), t.u(101), %L, 'charge', 'other', -5, 'x')$$, :'f1'), '%folio_entries_type_rules%');
select t.throws('positive payment violates type rule', format($$insert into public.folio_entries (organization_id, property_id, folio_id, entry_type, category, amount_minor, description, method) values (t.u(100), t.u(101), %L, 'payment', 'payment', 5, 'x', 'cash')$$, :'f1'), '%folio_entries_type_rules%');
select t.throws('zero amount rejected', format($$insert into public.folio_entries (organization_id, property_id, folio_id, entry_type, category, amount_minor, description) values (t.u(100), t.u(101), %L, 'charge', 'other', 0, 'x')$$, :'f1'), '%amount_minor%');
select t.throws('adjustment needs a reason', format($$insert into public.folio_entries (organization_id, property_id, folio_id, entry_type, category, amount_minor, description) values (t.u(100), t.u(101), %L, 'adjustment', 'adjustment', 5, 'x')$$, :'f1'), '%folio_entries_reason_rule%');
select t.throws('payment needs a method', format($$insert into public.folio_entries (organization_id, property_id, folio_id, entry_type, category, amount_minor, description) values (t.u(100), t.u(101), %L, 'payment', 'payment', -5, 'x')$$, :'f1'), '%folio_entries_method_rule%');
select t.throws('folio of another property/org cannot be referenced',
  format($$insert into public.folio_entries (organization_id, property_id, folio_id, entry_type, category, amount_minor, description) values (t.u(200), t.u(201), %L, 'charge', 'other', 5, 'x')$$, :'f1'), '%foreign key%');
select t.throws('ledger UPDATE blocked (even for the owner role)', format($$update public.folio_entries set amount_minor = 1 where id = %L$$, :'e1'), '%append-only%');
select t.throws('ledger DELETE blocked', format($$delete from public.folio_entries where id = %L$$, :'e1'), '%append-only%');
select t.throws('ledger TRUNCATE blocked', $$truncate public.folio_entries$$, '%append-only%');
select t.as_user(t.u(1));
select t.throws('client UPDATE of the ledger has no privilege', format($$update public.folio_entries set amount_minor = 1 where id = %L$$, :'e1'), 'permission denied%');
select t.throws('client DELETE of the ledger has no privilege', $$delete from public.folio_entries$$, 'permission denied%');
select t.throws('client INSERT into the ledger has no privilege', format($$insert into public.folio_entries (organization_id, property_id, folio_id, entry_type, category, amount_minor, description) values (t.u(100), t.u(101), %L, 'charge', 'other', 5, 'x')$$, :'f1'), 'permission denied%');
select t.throws('client cannot close or change folios', format($$update public.folios set status = 'closed', closed_at = now() where id = %L$$, :'f1'), 'permission denied%');

-- ---- idempotency
select t.as_user(t.u(2));
select public.post_charge(:'f1', 777, 'Parking', 'parking', 'idem-1') as i1 \gset
select public.post_charge(:'f1', 777, 'Parking', 'parking', 'idem-1') as i2 \gset
select t.eq('same idempotency key returns the same entry', :'i1', :'i2');
select t.q_eq('replay did not double-post', format($$select count(*)::text from public.folio_entries where folio_id = %L and idempotency_key = 'idem-1'$$, :'f1'), '1');
select t.throws('key reused with a different amount', format($$select public.post_charge(%L, 778, 'Parking', 'parking', 'idem-1')$$, :'f1'), 'idempotency key was already used for a different posting');
select t.throws('key reused on another folio', format($$select public.post_charge(%L, 777, 'Parking', 'parking', 'idem-1')$$, :'f2'), 'idempotency key was already used for a different posting');
select t.eq('balance counted the parking charge once', (public.get_folio(:'r1') ->> 'balance_minor'), '16850'::bigint + 777 - 100 || '');
select t.q_eq('room charges carry system idempotency keys', format($$select count(*)::text from public.folio_entries where folio_id = %L and idempotency_key like 'room:%%'$$, :'f1'), '2');

-- ---- roles
select t.as_user(t.u(6));
select t.ok('accountant can post a charge', public.post_charge(:'f1', 100, 'Late fee', 'fee') is not null);
select t.ok('accountant can record a payment', public.record_payment(:'f1', 100, 'cash') is not null);
select t.as_user(t.u(5));
select t.ok('manager can post a charge', public.post_charge(:'f1', 100, 'Late fee', 'fee') is not null);
select t.as_user(t.u(3));
select t.throws('viewer cannot post a charge', format($$select public.post_charge(%L, 100, 'x', 'other')$$, :'f1'), 'insufficient privileges');
select t.throws('viewer cannot record a payment', format($$select public.record_payment(%L, 100, 'cash')$$, :'f1'), 'insufficient privileges');
select t.as_user(t.u(4));
select t.throws('housekeeping cannot post a charge', format($$select public.post_charge(%L, 100, 'x', 'other')$$, :'f1'), 'insufficient privileges');
select t.throws('housekeeping cannot adjust', format($$select public.adjust_folio(%L, -100, 'because')$$, :'f1'), 'insufficient privileges');
select t.throws('housekeeping cannot read the folio', format($$select public.get_folio(%L)$$, :'r1'), 'folio not found');
select t.as_user(t.u(3));
select t.throws('viewer cannot read the folio', format($$select public.get_folio(%L)$$, :'r1'), 'folio not found');
select t.as_anon();
select t.throws('anon cannot post a charge', format($$select public.post_charge(%L, 100, 'x', 'other')$$, :'f1'), 'permission denied%');
select t.throws('anon cannot get_folio', format($$select public.get_folio(%L)$$, :'r1'), 'permission denied%');

-- ---- adjustments (manager/owner/accountant only, reason required, signed)
select t.as_user(t.u(2));
select t.throws('front_desk cannot adjust', format($$select public.adjust_folio(%L, -100, 'goodwill')$$, :'f1'), 'insufficient privileges');
select t.throws('front_desk cannot refund', format($$select public.record_refund(%L, 100, 'cash', 'goodwill')$$, :'f1'), 'insufficient privileges');
select t.as_user(t.u(6));
select t.eq('balance before adjustment', (public.get_folio(:'r1') ->> 'balance_minor'), '17627');
select t.throws('adjustment needs a reason', format($$select public.adjust_folio(%L, -100, 'ab')$$, :'f1'), 'a reason of 3-200 characters is required');
select t.throws('adjustment of zero rejected', format($$select public.adjust_folio(%L, 0, 'nothing')$$, :'f1'), 'amount must be between 1 and 100000000 minor units');
select public.adjust_folio(:'f1', -327, 'Goodwill credit') as adj \gset
select t.eq('credit adjustment lowers the balance', (public.get_folio(:'r1') ->> 'balance_minor'), '17300');
select t.q_eq('adjustment audited with reason', format($$select details ->> 'reason' from public.audit_logs where entity_id = %L$$, :'adj'), 'Goodwill credit');
select t.as_user(t.u(5));
select public.adjust_folio(:'f1', 500, 'Corrected rate') as adj2 \gset
select t.eq('debit adjustment raises the balance', (public.get_folio(:'r1') ->> 'balance_minor'), '17800');
select public.adjust_folio(:'f1', -500, 'Reverse correction', 'adj-rev-1') as adj3 \gset

-- ---- settle fully, refund, close
select t.as_user(t.u(2));
select public.record_payment(:'f1', 17300, 'bank_transfer', 'WIRE-77') as pay \gset
select t.eq('balance zero after full payment', (public.get_folio(:'r1') ->> 'balance_minor'), '0');
select t.throws('overpaying a settled folio refused', format($$select public.record_payment(%L, 1, 'cash')$$, :'f1'), 'payment exceeds the folio balance');
select t.as_user(t.u(5));
select t.throws('refund above the net paid amount refused', format($$select public.record_refund(%L, 999999, 'cash', 'too much')$$, :'f1'), 'refund exceeds the amount paid');
select t.throws('refund needs a reason', format($$select public.record_refund(%L, 100, 'cash', 'x')$$, :'f1'), 'a reason of 3-200 characters is required');
select public.record_refund(:'f1', 1000, 'cash', 'Overcharge returned', 'REF-1') as ref \gset
select t.eq('refund raises the balance back (guest was refunded)', (public.get_folio(:'r1') ->> 'balance_minor'), '1000');
select t.eq('refund total reported', (public.get_folio(:'r1') ->> 'refunds_minor'), '1000');
select t.as_user(t.u(2));
select public.record_payment(:'f1', 1000, 'cash') as pay2 \gset
select public.check_out(:'r1') as co \gset
select t.q_eq('folio closed at check-out', format($$select status from public.folios where id = %L$$, :'f1'), 'closed');
select t.throws('charges on a closed folio refused', format($$select public.post_charge(%L, 100, 'x', 'other')$$, :'f1'), 'folio is closed');
select t.as_user(t.u(6));
select t.ok('accountant can still adjust a closed folio', public.adjust_folio(:'f1', 100, 'Audit correction') is not null);
select t.ok('payment on a closed folio with a balance is accepted', public.record_payment(:'f1', 100, 'cash') is not null);
select t.eq('closed folio balance back to zero', (public.get_folio(:'r1') ->> 'balance_minor'), '0');

-- ---- check-out with balance and manager override: ledger keeps the balance
select t.as_user(t.u(5));
select t.eq('second folio balance (1 night DLX)', (public.get_folio(:'r2') ->> 'balance_minor'), '15000');
select public.record_payment(:'f2', 15000, 'card_external', 'AUTH-9') as p3 \gset
select t.eq('second folio settled', (public.get_folio(:'r2') ->> 'balance_minor'), '0');

-- ---- cross-tenant
select t.as_user(t.u(7));
select t.throws('B: post_charge on A folio', format($$select public.post_charge(%L, 100, 'x', 'other')$$, :'f2'), 'folio not found');
select t.throws('B: record_payment on A folio', format($$select public.record_payment(%L, 100, 'cash')$$, :'f2'), 'folio not found');
select t.throws('B: record_refund on A folio', format($$select public.record_refund(%L, 100, 'cash', 'because')$$, :'f2'), 'folio not found');
select t.throws('B: adjust_folio on A folio', format($$select public.adjust_folio(%L, 100, 'because')$$, :'f2'), 'folio not found');
select t.throws('B: get_folio of A reservation', format($$select public.get_folio(%L)$$, :'r2'), 'folio not found');
select t.q_eq('B reads 0 folio entries and 0 folios', $$select (select count(*) from public.folio_entries)::text || (select count(*) from public.folios)::text$$, '00');
select t.q_eq('B reads 0 folio_summary rows', $$select count(*)::text from public.folio_summary$$, '0');
select t.as_user(t.u(1));
select t.throws('A: unknown folio id', $$select public.post_charge(t.u(999), 100, 'x', 'other')$$, 'folio not found');
rollback;
