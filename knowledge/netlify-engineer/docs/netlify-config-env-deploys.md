# netlify.toml, environment variables and deploys

**Official source(s):**
- https://docs.netlify.com/build/configure-builds/file-based-configuration.md
- https://docs.netlify.com/build/environment-variables/overview.md
- https://docs.netlify.com/api-and-cli-guides/api-guides/get-started-with-api.md
- https://www.netlify.com/pricing/

**Date retrieved:** 2026-12-14  
**Prepared for:** Finn (`netlify-engineer`)

## Relevant technical information

- netlify.toml: [build] command/publish, [functions] directory, [[redirects]], [[headers]].
- Env vars in netlify.toml never reach Functions; secrets set in UI with 'Contains secret values'.
- Deploy status: `GET /api/v1/sites/{site_id}/deploys`; live when `state` is `ready`.
- Free: 300 credits/month; production deploy 15 credits; deploy previews free.

## Implementation guidance for HotelSync

- Production branch `main` (demo); verify `ready` before claiming success.

## Known limitations

- Full deploy state enum unverified.
