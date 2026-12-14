-- Append-only guest folio ledger in integer minor units with idempotency.
\set ON_ERROR_STOP off
do $$ begin if not exists (select 1 from pg_roles where rolname = 'hs_app') then create role hs_app nologin; end if; end $$;
-- Lets a non-superuser owner (e.g. the Supabase local `postgres` role) switch to hs_app; harmless for a superuser.
grant hs_app to current_user;
drop schema if exists ex_folio cascade;
create schema ex_folio;
set search_path = ex_folio;
create table folio_transactions (
  id serial primary key,
  folio_id int not null,
  kind text not null check (kind in ('charge','tax','payment','refund','adjustment')),
  amount_minor bigint not null,           -- signed: charges > 0, payments < 0
  currency char(3) not null default 'USD',
  idempotency_key text not null,
  created_at timestamptz not null default now(),
  unique (folio_id, idempotency_key)
);
grant usage on schema ex_folio to hs_app;
grant select, insert on folio_transactions to hs_app;   -- no UPDATE / DELETE: append-only
grant usage on sequence folio_transactions_id_seq to hs_app;

set role hs_app;
\echo '--- Post room charge $189.00 + 12% tax (basis points 1200, half-up) + payment $100'
insert into folio_transactions (folio_id, kind, amount_minor, idempotency_key) values
  (1, 'charge', 18900, 'night-2026-12-13'),
  (1, 'tax', (18900 * 1200 + 5000) / 10000, 'tax-night-2026-12-13'),
  (1, 'payment', -10000, 'pay-abc');
\echo '--- Retry the same payment (expect ERROR: duplicate key ... idempotency)'
insert into folio_transactions (folio_id, kind, amount_minor, idempotency_key) values (1, 'payment', -10000, 'pay-abc');
\echo '--- Try to edit history (expect ERROR: permission denied)'
update folio_transactions set amount_minor = 0 where kind = 'charge';
\echo '--- Try to delete history (expect ERROR: permission denied)'
delete from folio_transactions;
\echo '--- Correction is a reversing entry instead'
insert into folio_transactions (folio_id, kind, amount_minor, idempotency_key) values (1, 'adjustment', -500, 'goodwill-1');
\echo '--- Balance computed by the database (expect 18900 + 2268 - 10000 - 500 = 10668 cents)'
select folio_id, sum(amount_minor) as balance_minor, to_char(sum(amount_minor)/100.0, 'FM$999,990.00') as balance
from folio_transactions group by folio_id;
reset role;
drop schema ex_folio cascade;
