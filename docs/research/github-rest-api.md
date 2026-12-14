# GitHub REST API — Research

**Date researched:** 2026-12-14

**Researched by:** research agent (curl of official docs) for Nova (agent-console-engineer) and Vera (security-engineer)

Scope: how the HotelSync "Development Agent Console" can turn a super-admin-approved,
AI-proposed change set into a single commit on GitHub (so Netlify redeploys), using a
fine-grained personal access token (PAT) and the REST API only.

## Official sources

All fetched with `curl` on 2026-12-14 (text extraction of the rendered docs pages):

- REST API overview: https://docs.github.com/en/rest
- Git references: https://docs.github.com/en/rest/git/refs
- Git commits: https://docs.github.com/en/rest/git/commits
- Git trees: https://docs.github.com/en/rest/git/trees
- Git blobs: https://docs.github.com/en/rest/git/blobs
- Repository contents: https://docs.github.com/en/rest/repos/contents
- Branch protection (REST): https://docs.github.com/en/rest/branches/branch-protection
- Repository rules (REST): https://docs.github.com/en/rest/repos/rules
- About rulesets: https://docs.github.com/en/repositories/configuring-branches-and-merges-in-your-repository/managing-rulesets/about-rulesets
- About protected branches: https://docs.github.com/en/repositories/configuring-branches-and-merges-in-your-repository/managing-protected-branches/about-protected-branches
- Managing personal access tokens: https://docs.github.com/en/authentication/keeping-your-account-and-data-secure/managing-your-personal-access-tokens
- Permissions required for fine-grained PATs: https://docs.github.com/en/rest/authentication/permissions-required-for-fine-grained-personal-access-tokens
- Rate limits: https://docs.github.com/en/rest/using-the-rest-api/rate-limits-for-the-rest-api
- API versions: https://docs.github.com/en/rest/about-the-rest-api/api-versions
- Commit signature verification: https://docs.github.com/en/authentication/managing-commit-signature-verification/about-commit-signature-verification

Live observations (not docs) were made against `https://api.github.com/repos/Drobens3/HotelSync`
— see "Open questions and decisions".

## Relevant findings

### Headers and versioning

- Every endpoint page recommends `Accept: application/vnd.github+json` ("Setting to
  application/vnd.github+json is recommended") and its curl samples send
  `Authorization: Bearer <YOUR-TOKEN>` and `X-GitHub-Api-Version: 2026-03-10`
  (https://docs.github.com/en/rest/git/refs).
- "The API version name is based on the date when the API version was released. For example,
  the API version 2026-03-10 was released on Tue, 10 Mar 2026."
  (https://docs.github.com/en/rest/about-the-rest-api/api-versions)
- "Requests without the X-GitHub-Api-Version header will default to use the 2022-11-28
  version." and "If you specify an API version that is no longer supported, you will receive a
  410 Gone response." Previous versions are supported "for at least 24 more months following the
  release of the new API version." (same URL)
- Breaking changes (e.g. adding a new required parameter, changing auth requirements) only ship in
  new versions; additive changes appear in all supported versions (same URL).

### Atomic multi-file commit via the Git Data API

1. **Get the branch ref** — `GET /repos/{owner}/{repo}/git/ref/{ref}` with `ref` formatted as
   `heads/<branch name>`. "If the :ref doesn't match an existing ref, a 404 is returned."
   Status codes: 200, 404, 409. Response contains `object.sha` (commit SHA). Permission:
   "Contents" repository permissions (read) (https://docs.github.com/en/rest/git/refs).
2. **Get the commit** — `GET /repos/{owner}/{repo}/git/commits/{commit_sha}` returns the commit
   including its `tree.sha`. Status codes: 200, 404, 409. Contents (read)
   (https://docs.github.com/en/rest/git/commits).
3. **(Optional) Create blobs** — `POST /repos/{owner}/{repo}/git/blobs`, body `content`
   (required) and `encoding` ("utf-8" and "base64" are supported; default utf-8). Status codes:
   201, 403, 404, 409, 422. Contents (write) (https://docs.github.com/en/rest/git/blobs).
4. **Create a tree** — `POST /repos/{owner}/{repo}/git/trees`, body:
   - `tree` (required): array of `{path, mode, type, sha | content}`. `mode` is one of
     `100644` (file), `100755` (executable), `040000` (subdirectory), `160000` (submodule),
     `120000` (symlink). `type` is `blob`, `tree` or `commit`.
   - `sha`: "If the value is null then the file will be deleted." "Use either tree.sha or
     content ... Using both tree.sha and content will return an error."
   - `content`: "GitHub will write this blob out and use that SHA for this entry." (so step 3 is
     optional for text files).
   - `base_tree`: "Entries defined in the tree parameter will overwrite items from base_tree with
     the same path. If you're creating new changes on a branch, then normally you'd set base_tree
     to the SHA1 of the Git tree object of the current latest commit". If omitted, "all files which
     were a part of the parent commit's tree and were not defined in the tree parameter will be
     listed as deleted by the new commit."
   - "Returns an error if you try to delete a file that does not exist."
   - Status codes: 201, 403, 404, 409, 422. Contents (write)
     (https://docs.github.com/en/rest/git/trees).
   - Example from docs:
     `-d '{"base_tree":"9fb0...8312","tree":[{"path":"file.rb","mode":"100644","type":"blob","sha":"44b4...6132"}]}'`
5. **Create a commit** — `POST /repos/{owner}/{repo}/git/commits`, body: `message` (required),
   `tree` (required), `parents` ("If omitted or empty, the commit will be written as a root
   commit. For a single parent, an array of one SHA should be provided"), optional `author`,
   `committer` ("By default, the author will be the authenticated user and the current date"),
   optional `signature` (ASCII-armored detached PGP). Status codes: 201, 404, 409, 422. Contents
   (write) (https://docs.github.com/en/rest/git/commits).
6. **Update the ref** — `PATCH /repos/{owner}/{repo}/git/refs/{ref}`, body `sha` (required) and
   `force`: "Indicates whether to force the update or to make sure the update is a fast-forward
   update. Leaving this out or setting it to false will make sure you're not overwriting work."
   Default: false. Status codes: 200, 409, 422 ("Validation failed, or the endpoint has been
   spammed."). Permission: "Contents" (write), or "Contents" (write) and "Workflows" (write)
   (https://docs.github.com/en/rest/git/refs). Note the docs' own curl sample uses
   `"force":true` — HotelSync must NOT copy that.

Inference: steps 3–5 only create unreferenced Git objects; nothing is visible on `main` (and
Netlify does not redeploy) until step 6 succeeds, which is what makes the change set atomic.
Inference: a non-fast-forward update with `force:false` is rejected with 422 (the docs list 422
as "Validation failed" but do not quote the exact error message; the commonly seen message
"Update is not a fast forward" must be verified in a sandbox repo).

The tree docs also state: "If you use this endpoint to add, delete, or modify the file contents
in a tree, you will need to commit the tree and then update a branch to point to the commit."
(https://docs.github.com/en/rest/git/trees)

### Repository contents API (single-file alternative)

- `PUT /repos/{owner}/{repo}/contents/{path}` — body `message` (required), `content` (required,
  "The new file content, using Base64 encoding"), `sha` ("Required if you are updating a file.
  The blob SHA of the file being replaced."), `branch` (default: the repository's default
  branch), `committer`/`author` (name and email required inside the object, otherwise 422).
  Status codes: 200, 201, 404, 409, 422 (https://docs.github.com/en/rest/repos/contents).
- "If you use this endpoint and the 'Delete a file' endpoint in parallel, the concurrent requests
  will conflict and you will receive errors. You must use these endpoints serially instead."
  (same URL)
- `DELETE /repos/{owner}/{repo}/contents/{path}` requires `sha` (Required); status codes include
  409 and 422 (same URL).
- Get contents: files ≤1 MB fully supported; 1–100 MB only raw/object media types; >100 MB
  "not supported" (same URL).
- Inference: one PUT = one commit per file, so a multi-file proposal would produce several
  commits and several Netlify builds, with a partially-applied state between them. The docs list
  409 Conflict but do not spell out that a stale `sha` yields 409; treat that mapping as
  unverified.

### Fine-grained PAT permissions and scoping

- Git refs/commits/trees/blobs write endpoints: "Contents" repository permissions (write); reads:
  "Contents" (read) (https://docs.github.com/en/rest/authentication/permissions-required-for-fine-grained-personal-access-tokens).
- "Workflows" (write) is listed as an additional permission for `PUT/DELETE .../contents/{path}`
  and `POST/PATCH .../git/refs`; contents docs: "The workflow scope is also required in order to
  modify files in the .github/workflows directory" (classic tokens wording)
  (https://docs.github.com/en/rest/repos/contents). Inference: if the token lacks Workflows
  write, ref updates that touch `.github/workflows/` should be refused — desirable for HotelSync.
- `GET /repos/{owner}/{repo}` is under "Metadata" (read) (permissions page). The PAT docs'
  example URL creates "a token with contents:read and metadata:read" and lists `metadata` as
  read-only (https://docs.github.com/en/authentication/keeping-your-account-and-data-secure/managing-your-personal-access-tokens).
- "Get branch protection" requires "Administration" (read); "Get rules for a branch"
  (`GET /repos/{owner}/{repo}/rules/branches/{branch}`) requires only "Metadata" (read) and
  returns "all active rules that apply"; rulesets in "evaluate" or "disabled" status are not
  returned (https://docs.github.com/en/rest/branches/branch-protection,
  https://docs.github.com/en/rest/repos/rules).
- Responses carry an `X-Accepted-GitHub-Permissions` header naming required permissions
  (permissions page).
- Token scoping: "Each token is limited to access resources owned by a single user or
  organization." Under Repository access choose "Only select repositories"; "Tokens always
  include read-only access to all public repositories on GitHub." (PAT page)
- Expiration: `expires_in` "Integer between 1 and 366, or none"; default 30 days. "Infinite
  lifetimes are allowed but may be blocked by a maximum lifetime policy". "GitHub automatically
  removes personal access tokens that haven't been used in a year." (PAT page)
- "A token cannot grant additional access capabilities to a user." (PAT page)
- Fine-grained PAT gaps include contributing to repos where the user is an outside/repository
  collaborator and calling the Checks API (PAT page).

### Rate limits

- Authenticated PAT: 5,000 requests/hour (shared with OAuth/GitHub App requests on the user's
  behalf); unauthenticated: 60/hour
  (https://docs.github.com/en/rest/using-the-rest-api/rate-limits-for-the-rest-api).
- Secondary limits: ≤100 concurrent requests; ≤900 points/minute per REST endpoint (GET = 1
  point, POST/PATCH/PUT/DELETE = 5); ≤90 s CPU per 60 s; "no more than 80 content-generating
  requests per minute and no more than 500 content-generating requests per hour"; limits "are
  subject to change without notice" (same URL).
- Exceeded limits return 403 or 429. Primary: wait until `x-ratelimit-reset`. Secondary: honour
  `retry-after`; otherwise wait at least one minute, then exponential backoff; "Continuing to make
  requests while you are rate limited may result in the banning of your integration." (same URL)
- Headers: `x-ratelimit-limit`, `-remaining`, `-used`, `-reset`, `-resource`. "There is not a way
  to check the status of your secondary rate limit." (same URL)

### Branch protection and rulesets

- Protected-branch rules can require pull request reviews, status checks, signed commits, linear
  history, and "Restrict who can push to matching branches"; by default they disable force pushes
  and deletion (https://docs.github.com/en/repositories/configuring-branches-and-merges-in-your-repository/managing-protected-branches/about-protected-branches).
- "If you enable required reviews, collaborators can only push changes to a protected branch via a
  pull request that is approved" (same URL).
- "By default, the restrictions of a branch protection rule don't apply to people with admin
  permissions to the repository" unless "Do not allow bypassing the above settings" is set (same URL).
- Required signed commits: "contributors and bots can only push commits that have been signed and
  verified to the branch" (same URL).
- Rulesets layer with branch protection: "all applicable rules are enforced", "the most
  restrictive version of the rule applies"; up to 75 rulesets per repo; bypass lists can include
  roles, teams or GitHub Apps; rulesets are available for public repos on GitHub Free
  (https://docs.github.com/en/repositories/configuring-branches-and-merges-in-your-repository/managing-rulesets/about-rulesets).
- Commit signing: "GitHub will automatically use GPG to sign commits you make using the web
  interface" (https://docs.github.com/en/authentication/managing-commit-signature-verification/about-commit-signature-verification).
  The docs fetched do not state whether REST-created commits by a fine-grained PAT are signed.

## Technical limitations

- No single-call multi-file commit exists in REST; it takes ≥4 calls (ref, commit, tree, commit
  create, ref update), plus blobs for binary content. Each POST/PATCH costs 5 secondary-limit
  points and counts as content creation (80/min, 500/hour).
- Git Data endpoints do not merge or rebase: if `main` moves between "get ref" and "update ref",
  the update fails (fast-forward check) and the whole sequence must be rebuilt on the new head.
- Tree `content` is a string; binary files need blobs with `encoding: base64`.
- Contents API is single-file per commit and must be serialised; >1 MB reads are limited.
- Exact 409/422 error bodies are not documented per cause; code must treat them generically and
  re-read state.
- Fine-grained PATs expire (max 366 days via `expires_in`, or none if policy permits) — an expired
  token silently disables deploys from the console until rotated.
- If `main` ever requires PRs, signed commits or status checks, a direct ref update by a non-bypass
  actor is blocked; admin bypass applies only to branch protection rules not set to "Do not allow
  bypassing".
- Rate-limit values "can vary from one response to the next" across regions; do not rely on
  exact remaining counts (rate-limit page).

## Architecture implications for HotelSync

- **Approval binds to content and base.** An approval record must store (a) a hash of the exact
  proposal (paths, modes, full new contents, deletions, commit message) and (b) the base commit
  SHA the proposal was generated/reviewed against. The executor re-hashes the proposal at commit
  time and refuses if it differs from the approved hash.
- **Stale detection via ref SHA.** Before building the tree, `GET git/ref/heads/main`; if
  `object.sha` ≠ approved base SHA, mark the proposal *stale* and require re-review rather than
  silently rebasing. This also guarantees the reviewed diff equals the committed diff relative
  to its parent.
- **Parent = approved base SHA; `base_tree` = that commit's tree.** Never use a freshly fetched
  head as parent after approval.
- **`force: false` always.** The final `PATCH git/refs/heads/main` with `force:false` (explicitly
  sent) is the race guard: if `main` advanced between the check and the update, GitHub rejects
  the non-fast-forward update (Inference: 422) and no deploy happens. Treat 409/422 as "stale"
  and never retry with `force:true`.
- **Idempotency.** Record the created commit SHA before the ref update; on retry after a timeout,
  re-read the ref — if it already equals the new commit SHA, the commit succeeded.
- **Server-side only.** The PAT must live in a server-side secret (e.g. Netlify Function env var),
  never in the browser bundle; only the super-admin-authorised server function calls GitHub.
- **Deploy trigger.** Inference: Netlify builds on the push of the ref update, so one approved
  proposal = one commit = one build.

## Recommended implementation

1. Token: fine-grained PAT, resource owner `Drobens3`, "Only select repositories" →
   `Drobens3/HotelSync`, permissions Contents: read and write, Metadata: read; no Workflows
   permission (blocks changes under `.github/workflows/`, inference above); expiration ≤90 days
   with a rotation reminder. Consider a dedicated bot account later (open question).
2. Headers on every call:
   ```
   Accept: application/vnd.github+json
   Authorization: Bearer ${GITHUB_TOKEN}
   X-GitHub-Api-Version: 2026-03-10
   ```
   (Pin the version; 410 means the pinned version was retired.)
3. Commit sequence (server function, sequential, no parallel requests):
   ```
   GET  /repos/Drobens3/HotelSync/git/ref/heads/main          -> head = object.sha
        if head != approval.baseSha -> status=stale, stop
   GET  /repos/Drobens3/HotelSync/git/commits/{head}           -> baseTree = tree.sha
   POST /repos/Drobens3/HotelSync/git/blobs   (binary files only, encoding=base64)
   POST /repos/Drobens3/HotelSync/git/trees
        {"base_tree": baseTree, "tree": [
          {"path":"src/x.js","mode":"100644","type":"blob","content":"..."},
          {"path":"old.js","mode":"100644","type":"blob","sha":null}]}   -> newTree
   POST /repos/Drobens3/HotelSync/git/commits
        {"message": "...", "tree": newTree, "parents": [head]}         -> newCommit
   PATCH /repos/Drobens3/HotelSync/git/refs/heads/main
        {"sha": newCommit, "force": false}
   ```
4. Error mapping: 401 → token invalid/expired (alert admin); 403/429 with
   `x-ratelimit-remaining: 0` or `retry-after` → back off per rate-limit doc; 404 → wrong repo or
   token not scoped to it; 409/422 on ref update → stale, require re-approval; 410 → API version
   retired.
5. Pre-flight check (optional, Metadata read): `GET /repos/{o}/{r}/rules/branches/main` to
   detect active rulesets that would block the direct update, and surface them in the console.
6. Audit log: approval id, proposal hash, base SHA, new tree SHA, new commit SHA, response status,
   `x-github-request-id`.
7. Validate paths server-side before tree creation (no `..`, no `.github/workflows/`, no secrets
   files, allowlisted directories).

## Open questions and decisions

Observed on 2026-12-14 via `curl https://api.github.com/repos/Drobens3/HotelSync` and related
endpoints. Caveat: these requests went through the session's egress proxy, which appears to
attach credentials (response showed `X-Ratelimit-Limit: 15000` and `permissions.admin: true`),
so they are not truly anonymous observations.

- Repo `Drobens3/HotelSync` is **public**, default branch `main`.
- `GET /branches/main` → `"protected": false`, `protection.enabled: false`, required status
  checks `enforcement_level: "off"`; `main` head was `5db9b692aff90f1b12b84729a8915b16a8b0effc`
  at time of check.
- `GET /branches/main/protection` → 404 `"Branch not protected"`.
- `GET /rules/branches/main` → `[]` (no active rulesets); `GET /rulesets` → `[]`.

Decisions needed:

- Should `main` get protection/rulesets (e.g. block force pushes and deletion)? Blocking force
  pushes and deletions is compatible with the fast-forward flow. Requiring PRs or signed commits
  would break direct ref updates unless the token's user is in the bypass list (Inference).
- Alternative: commit to a `console/*` branch and open a PR, keeping `main` protected — more
  calls, needs Pull requests permission, but adds GitHub-side review.
- Token owner: the repo owner's personal account vs. a dedicated machine user (author identity of
  commits defaults to the authenticated user).
- Commit author/committer fields: set an explicit "HotelSync Agent Console" author, or leave the
  default token user?
- Token expiry and rotation ownership (Vera).
- Whether to also store the Netlify deploy id/link against the commit SHA.

## Research blockers

- WebFetch unavailable; docs were read through curl text extraction, so tables lost formatting
  (content verified by grep, not visually).
- The docs do not document the exact error messages for non-fast-forward ref updates (422) or
  contents-API stale `sha` (409); these mappings need a sandbox test with a real fine-grained PAT.
- Could not confirm whether REST-created commits via a fine-grained PAT are signed/verified (only
  web-interface signing is documented in the page read).
- Could not verify "Metadata: read" is automatically added to fine-grained PATs; the docs read
  only show it as an available read permission.
- Repo observations were made through an authenticated proxy, not with the planned PAT; repeat
  them with the production token (rules endpoint needs only Metadata read).
- OWASP pages were not reachable from this container (host blocked); not needed for this doc.
