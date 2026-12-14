# Row Level Security patterns (Supabase)

**Official source(s):**
- https://supabase.com/docs/guides/database/postgres/row-level-security.md

**Date retrieved:** 2026-12-14  
**Prepared for:** Ellis (`database-engineer`)

## Relevant technical information

- Enable RLS on every exposed table; policies per operation with `using` / `with check`.
- Wrap `auth.uid()` as `(select auth.uid())` for per-statement evaluation; add `to authenticated`.
- Index columns used in policies; security definer helpers in a non-exposed schema.

## Implementation guidance for HotelSync

- Membership helper `private.is_org_member(org)`; tested in examples/02.

## Known limitations

- Local examples simulate auth.uid() — re-test on a real Supabase project in Phase 3.
