---
name: supabase-auth
description: "Implement Supabase Auth for HotelSync: email/password, verification, reset, Google OAuth, profiles, platform roles, manual super_admin promotion and server-side token validation."
---

# Skill: Supabase Auth

**Skill name:** `supabase-auth`
**Used by:** Vera (`security-engineer`), Sage (`supabase-auth-engineer`), Ellis (`database-engineer`)

## Purpose

Provide secure, documented authentication with a database-backed super_admin that users cannot grant themselves.

## When to use it

- Building sign-up/sign-in/reset/OAuth flows.
- Creating the profiles table or role checks.
- Validating tokens in Netlify Functions.

## Required practices

1. Client: `signUp` (with `emailRedirectTo`), `signInWithPassword`, `resetPasswordForEmail(email, { redirectTo })`, `updateUser({ password })`, `signInWithOAuth({ provider: 'google' })`, `signOut` (see `docs/research/supabase.md`).
2. `public.profiles(id uuid primary key references auth.users on delete cascade, platform_role text not null default 'user' check (platform_role in ('user','super_admin')))` filled by a `security definer set search_path = ''` trigger.
3. Users may update only non-privileged profile columns; `platform_role` changes are blocked for clients (column privileges or trigger).
4. Promotion only via `supabase/manual/promote-super-admin.sql`, run by the owner in the SQL Editor.
5. Functions: verify the bearer token (`getClaims()` / `getUser()`), then read `platform_role` from the database — never from JWT user metadata.
6. Use the publishable key in the browser; never ship a secret/service-role key to the browser or use it for the Development Agent Console.

## Implementation guidelines

- Configure Site URL and Redirect URLs (Netlify production + deploy previews) in Supabase Auth settings.
- Google: create an OAuth client in Google Cloud, add the Supabase callback URL as authorized redirect URI, paste client ID/secret into Supabase (never into the repo).
- Built-in email sender is rate-limited (2/hour on Free); configure custom SMTP for real use.

## Security considerations

- Never auto-promote the first user.
- Re-check the role on every privileged request (no caching of super_admin in the client).
- Do not log tokens.

## Validation checklist

- [ ] Default role `user` on signup.
- [ ] Self-promotion blocked (test).
- [ ] Functions validate token + DB role.
- [ ] OAuth redirect URLs documented.

## Relevant examples

- `knowledge/supabase-auth-engineer/examples/01-profiles-and-role-guard/` (executed on local PostgreSQL with a simulated auth schema).
- `knowledge/supabase-auth-engineer/examples/02-promote-super-admin/` (executed).
