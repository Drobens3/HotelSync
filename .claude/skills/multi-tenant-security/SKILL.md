---
name: multi-tenant-security
description: "Enforce HotelSync tenant isolation (organization \u2192 property) in PostgreSQL RLS and in every Netlify Function, and prove it with negative tests."
---

# Skill: Multi Tenant Security

**Skill name:** `multi-tenant-security`
**Used by:** Rowan (`software-architect`), Vera (`security-engineer`), Quinn (`qa-engineer`), Sage (`supabase-auth-engineer`), Ellis (`database-engineer`)

## Purpose

Guarantee that one hotel organization can never read or modify another's data.

## When to use it

- Creating a tenant table, policy, Function or query.
- Writing isolation tests.
- Reviewing any data-access change.

## Required practices

1. Every tenant row carries `organization_id` (and `property_id` where relevant) with FKs.
2. Enable RLS on every tenant table; policies use membership helpers such as `private.is_org_member(organization_id)` with `(select auth.uid())`.
3. Policies are `to authenticated`; no policy for `anon` on tenant data.
4. Functions also verify membership/permission for the requested property (defense in depth; OWASP API1 BOLA).
5. Never rely on frontend filtering or on `user_metadata` for tenancy.
6. Index columns used by policies.

## Implementation guidelines

- Prototype reference: `backend/migrations/versions/0001_initial_schema.py` (RLS with `app.current_org_id`, non-owner app role).
- Supabase mapping: `organization_members(user_id, organization_id, role)` + `user_property_access`.
- Super admin is a platform role; it does **not** implicitly read tenant guest data in the hotel app.

## Security considerations

- Test with two tenants: every read/write across tenants must return zero rows or 403/404.
- IDs in URLs are never trusted without a membership check.

## Validation checklist

- [ ] RLS enabled + forced where applicable.
- [ ] Policy per operation.
- [ ] Cross-tenant negative tests pass.
- [ ] Function-level check present.

## Relevant examples

- `knowledge/database-engineer/examples/02-rls-tenant-isolation/` (executed on local PostgreSQL).
- `knowledge/security-engineer/examples/01-cross-tenant-negative-test/` (executed).
