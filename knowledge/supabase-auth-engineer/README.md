# Knowledge folder — Sage (Supabase Auth Engineer)

Agent ID: `supabase-auth-engineer` · Model: `sonnet` · Agent file: [`.claude/agents/supabase-auth-engineer.md`](../../.claude/agents/supabase-auth-engineer.md)

Sage must read this entire folder before answering or implementing changes (see the agent's **Before you answer** section).

## Contents

### docs/ — reference notes derived from official documentation

- [Password auth and Google sign-in](docs/supabase-password-and-google-auth.md)
- [Profiles, roles and server-side JWT verification](docs/profiles-roles-and-jwt.md)

### examples/ — worked examples (real execution records)

| Example | Result |
|---|---|
| [Profiles, default role and self-promotion block](examples/01-profiles-and-role-guard/README.md) | PASSED |
| [Manual super_admin promotion script](examples/02-promote-super-admin/README.md) | PASSED |
| [Google OAuth configuration checklist](examples/03-google-oauth-config/README.md) | design artifact (not executable) |

### Related project research

- [`docs/research/supabase.md`](../../docs/research/supabase.md)
- [`docs/research/owasp-security.md`](../../docs/research/owasp-security.md)

## Maintenance

- Owned by Atlas (agent-builder). Every note cites an official source URL and its retrieval date.
- Re-run examples with `python3 scripts/run_knowledge_examples.py supabase-auth-engineer`; recorded output is generated, never hand-edited.
