# Secret handling for HotelSync

**Official source(s):**
- https://cheatsheetseries.owasp.org/cheatsheets/Secrets_Management_Cheat_Sheet.html
- https://docs.netlify.com/build/environment-variables/overview.md
- https://docs.github.com/en/authentication/keeping-your-account-and-data-secure/managing-your-personal-access-tokens

**Date retrieved:** 2026-12-14  
**Prepared for:** Vera (`security-engineer`)

## Relevant technical information

- Netlify 'Contains secret values' variables are write-only/masked; secret scanning fails builds that include them; variables in netlify.toml do not reach Functions.
- Fine-grained GitHub tokens: single owner, selected repositories, expiry 1–366 days; grant Contents write + Metadata read, not Workflows.
- Supabase secret keys bypass RLS; publishable key is browser-safe.

## Implementation guidance for HotelSync

- Secrets: ANTHROPIC_API_KEY, GITHUB_TOKEN (Netlify secrets). Public: SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY.
- Scan diffs before every commit.

## Known limitations

- Whether API-created commits are signed with a fine-grained PAT was not verified.
