---
name: netlify-deployment
description: "Configure and verify HotelSync deployment on Netlify: netlify.toml, Functions, redirects, headers, caching, environment variables, GitHub continuous deployment and Free-plan limits."
---

# Skill: Netlify Deployment

**Skill name:** `netlify-deployment`
**Used by:** Rowan (`software-architect`), Finn (`netlify-engineer`)

## Purpose

Keep HotelSync deployable, secure and within the Free plan.

## When to use it

- Editing `netlify.toml`, build settings, env vars or deploy workflow.
- Verifying a deploy.

## Required practices

1. `[build] command`, `publish`, `[functions] directory = "netlify/functions"`; SPA fallback `/* → /index.html 200` after API redirects.
2. Security headers via `[[headers]]`; long cache for hashed assets, `no-cache` for `index.html`, `sw.js`, manifest.
3. Secrets (ANTHROPIC_API_KEY, GITHUB_TOKEN) set in the Netlify UI as secret values; variables in `netlify.toml` do not reach Functions.
4. Production branch drives deploys; deploy previews for branches.
5. Verify deploy state via the Netlify API/UI (`state: ready`) before reporting success.

## Implementation guidelines

- Free plan: 300 credits/month; a production deploy costs 15 credits (~20 deploys/month) — budget live-console commits accordingly (see `docs/research/netlify.md`).
- Function limits: 60 s sync, 15 min background, 6 MB buffered payload.

## Security considerations

- Netlify secret scanning fails builds that contain secret values — keep it on.
- No paid add-ons without approval.

## Validation checklist

- [ ] Build passes locally (`netlify build` or `npm run build`).
- [ ] Headers present on deploy.
- [ ] Env vars documented.
- [ ] Deploy verified.

## Relevant examples

- `knowledge/netlify-engineer/examples/02-netlify-toml-validation/` (executed).
- `knowledge/netlify-engineer/examples/01-function-handler/` (executed).
