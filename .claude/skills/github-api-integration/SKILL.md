---
name: github-api-integration
description: "Commit approved HotelSync changes atomically via the GitHub Git Data API with a fine-grained token, fast-forward-only ref updates, conflict detection and rate-limit handling."
---

# Skill: Github Api Integration

**Skill name:** `github-api-integration`
**Used by:** Vera (`security-engineer`), Nova (`agent-console-engineer`)

## Purpose

Turn an approved, validated proposal into exactly one GitHub commit — or no commit at all.

## When to use it

- Implementing the Development Agent Console commit step.
- Testing the approval workflow with a mocked GitHub API.

## Required practices

1. Sequence: GET ref → GET commit (tree sha) → POST blobs → POST trees (`base_tree`) → POST commits (`parents:[head]`) → PATCH ref `{sha, force:false}` (see `docs/research/github-rest-api.md`).
2. Before creating objects, compare the live head SHA with the proposal's base SHA; if different, mark the proposal stale.
3. Headers: `Accept: application/vnd.github+json`, `Authorization: Bearer <token>`, `X-GitHub-Api-Version` pinned.
4. Fine-grained token: only the HotelSync repository, Contents read/write, Metadata read; no Workflows permission; set an expiry.
5. Treat 409/422 on the ref update as a conflict: no retry with force.

## Implementation guidelines

- Build the tree only from validated, allow-listed paths.
- Commit message includes proposal ID and approving user ID; author is the bot identity.
- Respect secondary rate limits (content-creating requests per minute).

## Security considerations

- Never `force: true`.
- Token only in Functions; never logged.
- Do not bypass branch protection; surface the conflict to the owner.

## Validation checklist

- [ ] Mocked test: approve → one commit.
- [ ] Mocked test: stale base → no commit.
- [ ] Disallowed path → rejected before any API call.

## Relevant examples

- `knowledge/agent-console-engineer/examples/01-mocked-atomic-commit/` (executed against a local mock).
- `knowledge/security-engineer/examples/03-path-allowlist/` (executed).
