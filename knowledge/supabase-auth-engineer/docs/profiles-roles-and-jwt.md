# Profiles, roles and server-side JWT verification

**Official source(s):**
- https://supabase.com/docs/guides/auth/managing-user-data.md
- https://supabase.com/docs/guides/database/postgres/custom-claims-and-role-based-access-control-rbac
- https://supabase.com/docs/guides/auth/jwts.md

**Date retrieved:** 2026-12-14  
**Prepared for:** Sage (`supabase-auth-engineer`)

## Relevant technical information

- profiles table referencing auth.users on delete cascade, filled by a `security definer set search_path = ''` trigger.
- Never authorize from `user_metadata`/`raw_user_meta_data` (user-editable via updateUser).
- Server: prefer `getClaims()` (verifies against JWKS with asymmetric keys); `getUser()` calls Auth server; never trust `getSession()` on the server.

## Implementation guidance for HotelSync

- Read platform_role from the database per request; block client updates to platform_role (column privileges).

## Known limitations

- JWT custom claims stay stale until refresh — another reason to read the role from the DB.
