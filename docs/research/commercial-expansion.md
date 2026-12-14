# Commercial expansion — Research

**Date researched:** 2026-12-14
**Researched by:** Rowan (software-architect), for ADR-017 and ADR-018 in [DECISIONS.md](../DECISIONS.md)

## Official sources

### Attempted and blocked

These pages could not be read. The WebFetch tool returned the same DNS error for each: `getaddrinfo ENOTFOUND <host>`, with the note that the host is outside the session's allowed network domains. No content was retrieved, so nothing in this document comes from them.

| URL | Wanted for | Result (2026-12-14) |
|---|---|---|
| https://docs.stripe.com/payments/checkout | Hosted vs embedded Checkout; card data handling | Blocked: `getaddrinfo ENOTFOUND docs.stripe.com` |
| https://docs.stripe.com/webhooks | Signature verification, raw body, timestamp tolerance, retries, duplicate events | Blocked: `getaddrinfo ENOTFOUND docs.stripe.com` |
| https://docs.stripe.com/security/guide | PCI guidance, SAQ A eligibility for Checkout/Elements | Blocked: `getaddrinfo ENOTFOUND docs.stripe.com` |
| https://www.pcisecuritystandards.org/document_library/ | SAQ A eligibility criteria | Blocked: `getaddrinfo ENOTFOUND www.pcisecuritystandards.org` |

After the second blocked host, no further hosts were tried, following the tool's instruction. That means billing-provider docs (Stripe Billing, entitlements) and every channel manager or OTA connectivity page (for example Booking.com or Expedia connectivity programmes) were **not attempted**.

### Repository research reused (already verified earlier)

- [netlify.md](netlify.md): environment variables and the "Contains secret values" flag (§7), scheduled functions and the 30 s limit (§5), free-plan credits (§12).
- [supabase.md](supabase.md): `security definer` functions only in non-exposed schemas with `search_path = ''`, RLS helper patterns, and free-plan limits (500 MB database, pause after 1 week of inactivity).
- [../AI_AGENTS.md](../AI_AGENTS.md): the hotel-agent proposal/approval flow that the Phase 10 agent tools reuse.

## Relevant findings

### Phase 10 build scope (ADR-017)

No external research was needed. The five areas (work orders, inventory ledger, shifts, deterministic forecast, reports) use only Supabase Postgres, RLS and RPCs that already exist in the stack. The forecast formula is a design decision recorded in ADR-017, not a vendor fact.

### Payments, subscriptions, channels (ADR-018)

**No vendor facts were verified.** The following points are written from general architecture practice and are labelled as inferences. They must be checked against the blocked sources before implementation:

- *Inference:* using a provider-hosted payment page or provider-served payment fields keeps card numbers and CVV out of HotelSync's systems, which is the basis for a reduced PCI scope (likely SAQ A). Eligibility criteria are **not verified**.
- *Inference:* payment providers sign webhook requests; the signature must be checked over the raw body with an endpoint secret, and old timestamps rejected. Exact header name, signing scheme and tolerance are **not verified**.
- *Inference:* providers retry webhooks and can deliver duplicates or deliver them out of order, so handlers must be idempotent (unique provider event/payment id in the database). Retry policy is **not verified**.
- *Inference:* providers offer test mode with separate keys. Exact key prefixes and the test-card list are **not verified**.
- *Inference:* most channel managers and OTA connectivity APIs are paid or require a partner agreement and certification. **Not verified** for any named provider.
- Prices and fees for all of the above are **not verified** and must not be quoted to the owner from memory.

## Technical limitations

- Webhooks arrive without a user JWT. ADR-011 forbids the Supabase service-role key, so a webhook needs a new, narrow write path (for example a server-signed payload checked in the database, as ADR-016 does). That path is a new security decision.
- Channel sync needs periodic jobs. Netlify scheduled functions are limited to 30 s ([netlify.md](netlify.md) §5), and ADR-013 currently says no scheduled functions are used.
- Free-plan credits limit function invocations and deploys ([netlify.md](netlify.md) §12). A channel sync's cost in credits has not been estimated.

## Architecture implications

See ADR-018 Parts A–C: hosted checkout plus webhook-driven, idempotent folio postings; server-side entitlements for subscriptions; mapping tables, ARI push, idempotent reservation upserts and conflict handling for channels, with the double-booking exclusion constraint as the final guard.

## Recommended implementation

The free minimal slices that need no account:
1. Plans and entitlements read model, with one server-side limit enforced.
2. Channel mapping table, an ARI export, and a reservation-import RPC tested with fixture payloads.

Anything touching a real provider waits for the owner's approval and for the blockers below to be cleared.

## Open questions and decisions (owner)

- Merchant of record for guest payments: each hotel, or the platform?
- Which payment/billing provider, and test-mode account creation?
- Plan names, prices and limits for SaaS billing; tax/VAT handling.
- Which channel manager or OTA, and is a partner contract acceptable?
- Allow scheduled functions for non-AI sync work (an ADR-013 amendment)?

## Research blockers

1. `docs.stripe.com` is not on the session network allowlist (`getaddrinfo ENOTFOUND`, 2026-12-14). **To clear:** the owner adds the host to the environment's allowed domains (as ADR-009 did for other documentation hosts), then the Checkout, Webhooks, Security/PCI, Billing and Entitlements pages are re-read.
2. `www.pcisecuritystandards.org` is not on the allowlist (`getaddrinfo ENOTFOUND`, 2026-12-14). **To clear:** allow the host and read the current SAQ A eligibility criteria.
3. Channel manager and OTA connectivity documentation: not attempted (see above). **To clear:** the owner picks candidate providers, and their documentation hosts are allowed.
