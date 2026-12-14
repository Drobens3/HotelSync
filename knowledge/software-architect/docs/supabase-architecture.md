# Supabase architecture facts

**Official source(s):**
- https://supabase.com/docs/guides/api/api-keys
- https://supabase.com/docs/guides/database/postgres/row-level-security.md
- https://supabase.com/pricing

**Date retrieved:** 2026-12-14  
**Prepared for:** Rowan (`software-architect`)

## Relevant technical information

- Browser uses the publishable key (`sb_publishable_…`); secret keys (`sb_secret_…`) bypass RLS and must stay server-side.
- RLS with `(select auth.uid())`, `to authenticated`, indexes on policy columns; never authorize from `user_metadata`.
- Free plan: 500 MB database, 50,000 MAU, paused after 1 week of inactivity, max 2 active projects.

## Implementation guidance for HotelSync

- Functions call Supabase with the user's access token so RLS applies (no service key for the console).

## Known limitations

- Free projects pause after inactivity — the demo must be resumed before presentations.
