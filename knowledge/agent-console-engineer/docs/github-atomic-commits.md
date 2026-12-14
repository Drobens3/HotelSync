# GitHub Git Data API atomic commits

**Official source(s):**
- https://docs.github.com/en/rest/git/refs
- https://docs.github.com/en/rest/git/trees
- https://docs.github.com/en/rest/git/commits
- https://docs.github.com/en/rest/using-the-rest-api/rate-limits-for-the-rest-api

**Date retrieved:** 2026-12-14  
**Prepared for:** Nova (`agent-console-engineer`)

## Relevant technical information

- Sequence: GET ref → GET commit → POST blobs → POST trees (base_tree) → POST commits (parents) → PATCH ref {sha, force:false}.
- Without base_tree, files not listed are deleted. `force` defaults to false (fast-forward only).
- Headers: Accept application/vnd.github+json, Authorization Bearer, X-GitHub-Api-Version (2026-03-10 current).
- Rate limits: 5,000 req/h (PAT); secondary: 80 content-creating requests/min, 500/h.

## Implementation guidance for HotelSync

- Compare head SHA with proposal base SHA before writing; never force.

## Known limitations

- Exact error for non-fast-forward ref update not documented (inferred 422); verify in a sandbox repo.
