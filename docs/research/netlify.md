# Netlify — Research

**Date researched:** 2026-12-14
**Researched by:** research agent (curl of official docs) for Finn (netlify-engineer)

## Official sources

All pages below were fetched in full with `curl` (Markdown variants via the `.md` suffix) on 2026-12-14.

- https://docs.netlify.com/llms.txt (documentation index)
- https://docs.netlify.com/build/functions/overview.md
- https://docs.netlify.com/build/functions/get-started.md
- https://docs.netlify.com/build/functions/configuration.md
- https://docs.netlify.com/build/functions/api.md
- https://docs.netlify.com/build/functions/background-functions.md
- https://docs.netlify.com/build/functions/scheduled-functions.md
- https://docs.netlify.com/build/functions/environment-variables.md
- https://docs.netlify.com/build/functions/usage-and-billing.md
- https://docs.netlify.com/build/functions/trigger-on-events.md (fetched; only skimmed)
- https://docs.netlify.com/build/server.md
- https://docs.netlify.com/build/server/limits.md
- https://docs.netlify.com/build/ai-gateway/overview.md (partly read)
- https://docs.netlify.com/build/environment-variables/overview.md
- https://docs.netlify.com/build/environment-variables/get-started.md (partly read)
- https://docs.netlify.com/build/environment-variables/secrets-controller.md
- https://docs.netlify.com/build/frameworks/use-environment-variables-with-frameworks.md
- https://docs.netlify.com/build/configure-builds/file-based-configuration.md
- https://docs.netlify.com/build/configure-builds/build-hooks.md
- https://docs.netlify.com/build/frameworks/overview.md
- https://docs.netlify.com/build/frameworks/framework-setup-guides/nextjs/overview.md
- https://docs.netlify.com/build/frameworks/framework-setup-guides/vite.md
- https://docs.netlify.com/manage/routing/redirects/overview.md
- https://docs.netlify.com/manage/routing/redirects/rewrites-proxies.md
- https://docs.netlify.com/manage/routing/headers.md
- https://docs.netlify.com/deploy/deploy-overview.md
- https://docs.netlify.com/deploy/create-deploys.md
- https://docs.netlify.com/api-and-cli-guides/api-guides/get-started-with-api.md
- https://docs.netlify.com/manage/billing/billing-for-credit-based-plans/how-credits-work.md
- https://docs.netlify.com/manage/billing/billing-for-credit-based-plans/credit-based-pricing-plans.md
- https://www.netlify.com/pricing/ (HTML, converted to text) and https://www.netlify.com/pricing.md

## Relevant findings

### 1. Functions: model, file layout, signature

- A function is a file in the functions directory; default directory is `YOUR_BASE_DIRECTORY/netlify/functions`, configurable via `[functions] directory` in `netlify.toml` or the UI (https://docs.netlify.com/build/functions/configuration.md). Keep it outside the publish directory "so that your source files aren't deployed as part of your site" (same source).
- Entry files may be `netlify/functions/hello.mjs`, `netlify/functions/hello/hello.mjs` or `netlify/functions/hello/index.mjs`; if a `.js` and `.ts` file share a name, the JS one is deployed (https://docs.netlify.com/build/functions/get-started.md).
- Handler receives a web-platform `Request` and a Netlify `Context`, returns a `Response` (https://docs.netlify.com/build/functions/api.md):

```ts
import type { Context } from "@netlify/functions"

export default async (req: Request, context: Context) => {
  return new Response("Hello, world!")
}
```

- Routing via an exported `config` (https://docs.netlify.com/build/functions/overview.md):

```ts
export const config: Config = {
  path: "/hello",
}
```

- Default URL is `https://<YOUR DOMAIN>/.netlify/functions/<FUNCTION NAME>`; with a custom `path` the function is "only available at that path". `path` accepts arrays and `URLPattern` syntax (`/item/:sku`, `/sale/*`); named groups appear on `context.params`. Other `config` keys: `method`, `excludedPath`, `preferStatic`, `rateLimit`, `region`, `schedule`, `background`, `memory`, `vcpu` (https://docs.netlify.com/build/functions/configuration.md, https://docs.netlify.com/build/functions/api.md).
- `config.method` type: `'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE' | 'OPTIONS'` or array (https://docs.netlify.com/build/functions/api.md).
- `rateLimit` properties: `action` (`'rate_limit'` | `'rewrite'`), `aggregateBy` (`'domain'` | `'ip'`), `to`, `windowSize` (seconds), `windowLimit` (https://docs.netlify.com/build/functions/api.md).
- `context.waitUntil(promise)` extends execution after the response is sent; available for functions deployed on or after March 20, 2025; billed duration includes the async work and it is still bounded by the execution limit (https://docs.netlify.com/build/functions/api.md).
- Module format: `.mts`/`.mjs` always ES modules; `.ts`/`.js` follow `package.json` `"type"`. Docs recommend ES modules (https://docs.netlify.com/build/functions/configuration.md).
- Node runtime defaults to the build's Node version if it is a valid AWS Lambda runtime, else fallback Node.js 24; override with env var `AWS_LAMBDA_JS_RUNTIME` (e.g. `nodejs24.x`) set via UI/CLI/API, not `netlify.toml` (https://docs.netlify.com/build/functions/configuration.md).
- Language tabs on the get-started page are TypeScript, JavaScript and Go (Go via a Lambda-compatible API) (https://docs.netlify.com/build/functions/get-started.md). Inference: no Python runtime is documented for Netlify Functions on the pages read.
- Comparison table: Functions handle "One per instance" requests at once and do not support open connections such as WebSockets; state between requests is "Not guaranteed" (https://docs.netlify.com/build/server.md).

### 2. Function limits (default values table)

Source: https://docs.netlify.com/build/functions/configuration.md

| Setting | Default | Configurable? |
|---|---|---|
| Region | `cmh` (US East, Ohio) | Yes (Region: Pro and Enterprise) |
| Memory | 1024 MB | Yes (credit-based Pro and Enterprise only; 1024–4096 MB, or `vcpu` 0.5–2.0) |
| Synchronous execution limit | 60 seconds | No |
| Scheduled execution limit | 30 seconds | No |
| Background execution limit | 15 minutes | No |
| Buffered request/response payload | 6 MB | No |
| Streamed response payload | 20 MB | No |
| Background request/response payload | 256 KB | No |

- Footnote: binary payloads are Base64-encoded (~30% overhead), "effectively reducing the binary request payload size limit to 4.5 MB" (same source).
- Self-serve regions include `fra` (EU Frankfurt), `dub` (EU Ireland), `lhr` (EU London) among others; set in UI or per function with `region: "dub"` (same source).
- Framework adapters (e.g. Next.js) generate function files at build time, so `export const config` cannot be added to them; use the project-level UI region setting (same source).

### 3. Background functions

Source: https://docs.netlify.com/build/functions/background-functions.md

- Availability: "Credit-based plans, including Free, Personal, and Pro" and Enterprise. Legacy plans: not available except Enterprise (https://docs.netlify.com/build/functions/usage-and-billing.md).
- Run "for up to 15 minutes"; caller gets an immediate `202`. On error, "a retry happens after one minute. If it fails again, another retry happens two minutes later."
- Current syntax is `background: true` in config; the `-background` filename suffix is the "Legacy filename convention", "still fully supported".

```ts
export default async (req: Request) => {
  // Long-running work. The client has already received a 202 response.
}

export const config: Config = {
  background: true,
  path: "/process",
}
```

- "Background functions don't support response streaming because they don't return responses." Result must go to "a destination other than the originating client". Background request payload limit 256 KB (configuration page).

### 4. Streaming responses

Source: https://docs.netlify.com/build/functions/api.md

- Return a `ReadableStream` as the `Response` body. "Streaming functions have a 60-second execution limit and a 20 MB response size limit."
- Docs show piping an upstream SSE stream straight through:

```ts
return new Response(res.body, {
  headers: { "content-type": "text/event-stream" },
})
```

### 5. Scheduled functions

Source: https://docs.netlify.com/build/functions/scheduled-functions.md

- "This feature is available on all pricing plans." Cron in UTC; extensions `@hourly`, `@daily`, `@weekly`, `@monthly`, `@yearly` (not `@reboot`/`@annually`).

```ts
export default async (req: Request) => {
  const { next_run } = await req.json()
  console.log("Received event! Next invocation at:", next_run)
}

export const config: Config = {
  schedule: "@hourly",
}
```

- Or in `netlify.toml`: `[functions."test-scheduled-function"]` / `schedule = "@hourly"`.
- Limits: 30-second execution limit; run on schedule only for published (production) deploys, not Deploy Previews/branch deploys (manual "Run now" in UI); cannot be invoked by URL; no streaming. `schedule` is mutually exclusive with `path` (https://docs.netlify.com/build/functions/api.md).

### 6. Netlify Server (new, Early Access)

Sources: https://docs.netlify.com/build/server.md, https://docs.netlify.com/build/server/limits.md

- "Run your application's backend as a long-lived Node.js server"; Express, Fastify, Hono, Koa supported; one server per project, entry file `netlify/server/index.ts`. Early Access; GA on January 7, 2027.
- Free/Personal: 1 instance at a time; `small` (1 GB) only; request duration up to 30 minutes (2 hours on Pro+). Response status/headers must be sent within 20 seconds or `502`. Instance stops after 5 minutes idle (scale to zero); replaced after 8 hours. Outbound connections closed after 60 s with no data.
- Pricing: 3 credits per GB-hour of reserved memory. "Accounts created on or after December 16, 2026 are charged for all their Server usage, with no free period."
- "Full-stack frameworks, such as Next.js ... don't run on Netlify Server yet"; adapters usually handle every non-static path, so "we recommend that you use a server in projects that don't use one of these frameworks."

### 7. Environment variables and secrets

Sources: https://docs.netlify.com/build/environment-variables/overview.md, https://docs.netlify.com/build/functions/environment-variables.md, https://docs.netlify.com/build/environment-variables/secrets-controller.md

- Scopes: **Builds**, **Functions** (Functions, Edge Functions, Netlify Server, On-demand Builders), **Runtime** (forms, signed proxy redirects), **Post processing**. Setting specific scopes is "available on Pro and Enterprise plans"; by default variables apply to all scopes.
- Deploy contexts for values: Production, Deploy Previews, Branch deploys, Preview server, Local development, plus per-`Branch` values (wildcards like `release/*`).
- "Environment variables declared in a Netlify configuration file (`netlify.toml`) are not available to serverless functions." Variables declared in `netlify.toml` get only **Builds** and **Post processing** scope (https://docs.netlify.com/build/environment-variables/get-started.md).
- Values are fixed at deploy time: "To apply updated environment variable values, create a new deploy." Access via `process.env.VARIABLE_NAME`.
- Read-only vars available to functions at runtime: only `URL`, `SITE_NAME`, `SITE_ID`.
- Limits: keys up to 255 chars (letters, digits, underscore; must start with a letter); values up to 5,000 chars. In Lambda compatibility mode total env size cannot exceed 4 KB.
- **Contains secret values** (Secrets Controller): write-only after setting; must be set to explicit deploy contexts and scopes; flag cannot be removed; no `post processing` scope; "Only code running on Netlify's systems can read the original, unmasked values"; only the `dev` context is unmasked. CLI: `env:set --secret`; API: `is_secret: true`. The pricing page lists "Secrets controller" under "What everyone gets" (https://www.netlify.com/pricing/).
- Secret scanning: scans repo code and build output for secret values (plaintext, base64, URI-encoded; values >4 chars, non-boolean). "If the scanning process finds secret values, it fails the build". Controls: `SECRETS_SCAN_ENABLED`, `SECRETS_SCAN_OMIT_KEYS`, `SECRETS_SCAN_OMIT_PATHS`. Smart detection (no configuration) is Personal, Pro, Enterprise; tune with `SECRETS_SCAN_SMART_DETECTION_OMIT_VALUES` / `SECRETS_SCAN_SMART_DETECTION_ENABLED`.
- Browser exposure: framework prefixes (e.g. Next `NEXT_PUBLIC_`) embed values in the build; "You should not copy sensitive values into your build as these values are accessible to anyone inspecting your app files in the browser." Using a function at runtime "is the best option to avoid revealing sensitive values" (https://docs.netlify.com/build/frameworks/use-environment-variables-with-frameworks.md).
- AI Gateway: on credit-based plans, env vars for common AI providers (OpenAI, Anthropic, Google Gemini, ...) are auto-set, e.g. `ANTHROPIC_API_KEY` and `ANTHROPIC_BASE_URL`, "unless you want to provide your own API keys"; a project needs a production deploy for the gateway to activate (https://docs.netlify.com/build/ai-gateway/overview.md, https://docs.netlify.com/build/functions/environment-variables.md).

### 8. netlify.toml

Source: https://docs.netlify.com/build/configure-builds/file-based-configuration.md

- Normally at repo root; otherwise set base/package directory. `netlify.toml` settings override UI settings. Optional schema key `"$schema" = "https://open-api.netlify.com/netlify.schema.json"`.

```toml
[build]
  command = "npm run build"
  publish = "dist"
```

- `[build]` keys: `base`, `publish`, `command`, `environment`, `processing`. Context overrides: `[context.production]`, `[context.deploy-preview]`, `[context.branch-deploy]`, `[context.dev]`, `[context.<branchname>]`. `[[redirects]]` and `[[headers]]` are not context-aware.
- `[functions]`: `directory`, `node_bundler` (`esbuild`/`zisi`; TypeScript always esbuild), `external_node_modules`, `included_files`; per-function blocks like `[functions.api_payment]` or globs `[functions."api_*"]`.
- SPA fallback (https://docs.netlify.com/manage/routing/redirects/rewrites-proxies.md), "typically the last rule listed"; existing files are not shadowed unless forced with `!`/`force = true`:

```toml
[[redirects]]
  from = "/*"
  to = "/index.html"
  status = 200
```

- Proxy example: `/api/*  https://api.example.com/:splat  200` (same source).
- Headers (file-based-configuration page):

```toml
[[headers]]
  for = "/*"
  [headers.values]
    X-Frame-Options = "DENY"
```

- Custom headers "apply only to files Netlify serves from our own backing store"; for function/SSR responses "the function should return any required headers instead" (https://docs.netlify.com/manage/routing/headers.md).

### 9. Next.js (OpenNext adapter) and Vite/SPA

- "Netlify supports all major Next.js features with zero configuration, via our open-source OpenNext adapter"; supports 13.5+; older uses legacy runtime (https://docs.netlify.com/build/frameworks/framework-setup-guides/nextjs/overview.md).
- The adapter provisions a serverless Function for SSR, ISR, PPR, Route handlers/API routes and Server Actions, and an Edge Function for Middleware. Docs recommend not pinning the adapter version (same source).
- Limitations: Node.js Middleware has no C++ addons and no filesystem; headers/redirects evaluated after middleware; Netlify Forms needs extra code. Skew protection opt-in with `NETLIFY_NEXT_SKEW_PROTECTION=true` (same source).
- Typical settings: Next.js `next build` / publish `.next`; Vite `vite build` / publish `dist` (https://docs.netlify.com/build/frameworks/overview.md).
- Vite: `@netlify/vite-plugin` emulates functions, env vars, redirects etc. in the dev server; for Next.js use the Netlify CLI locally instead. SPAs using `pushState` "must add a rewrite rule" to avoid 404s (https://docs.netlify.com/build/frameworks/framework-setup-guides/vite.md, https://docs.netlify.com/build/functions/get-started.md).

### 10. Continuous deployment from GitHub

Sources: https://docs.netlify.com/deploy/create-deploys.md, https://docs.netlify.com/deploy/deploy-overview.md, https://docs.netlify.com/build/configure-builds/build-hooks.md

- Git CD uses "the Git provider's OAuth2 authentication or the Netlify GitHub App"; Netlify runs the build command and deploys on every push. Manual/API deploys do not run a build command.
- Production branch: deployed after every merge; changed under Project configuration > Developer settings > Continuous deployment > Branches and deploy contexts. Deploys are atomic.
- Deploy Previews: built automatically for pull requests; URL `deploy-preview-42--mysitename.netlify.app`; `X-Robots-Tag: noindex` added. Branch deploys require setup; URL `staging--mysitename.netlify.app`. Permalinks `<deployid>--mysitename.netlify.app` never change.
- Build hooks: POST to a unique URL, e.g. `curl -X POST -d '{}' https://api.netlify.com/build_hooks/<id>`; params `trigger_branch`, `trigger_title`, `clear_cache`; payload available as `INCOMING_HOOK_BODY`.
- Limit: 54,000 files per directory in the publish directory.

### 11. Netlify API: deploy status

Source: https://docs.netlify.com/api-and-cli-guides/api-guides/get-started-with-api.md

- Base `https://api.netlify.com/api/v1/`; auth `Authorization: Bearer <YOUR_PERSONAL_ACCESS_TOKEN>`. Password reset invalidates all tokens.
- Rate limit: 500 requests/minute for most requests; deploys via API "up to 3 times per minute and up to 100 times per day". Pagination: 100 items/page, `?page`, `?per_page`, `Link` header.
- `GET /api/v1/sites/{site_id}/deploys` lists deploys; `GET /api/v1/sites/{site_id}/deploys/{deploy_id}` or `GET /api/v1/deploys/{deploy_id}` gets one; `POST /api/v1/sites/{site_id}/deploys/{deploy_id}/restore` rolls back.
- `state` values named on this page: `preparing`, `prepared`, `uploading`, `uploaded`, `ready` ("Once the state changes to `ready`, the deploy is live"), and in examples `old` and `current`. The full enum (e.g. building/error states) lives in the OpenAPI spec, which could not be fetched (see blockers).

### 12. Free plan and pricing (credits model)

Sources: https://www.netlify.com/pricing/, https://www.netlify.com/pricing.md, https://docs.netlify.com/manage/billing/billing-for-credit-based-plans/how-credits-work.md, https://docs.netlify.com/manage/billing/billing-for-credit-based-plans/credit-based-pricing-plans.md

- Plans: Free $0 "300 credit limit"; Personal $9/month, 1,000 credits; Pro $20/month "with unlimited members", 3,000 credits (tiers up to 20,000); Enterprise custom.
- Free is a hard limit: "The free plan is always free, with hard monthly limits that cannot be exceeded or incur any costs." When credits run out "all of your web projects (sites/apps) are paused" and show `Site not available`; "if one project exceeds its limits, all projects on your account will be paused." Alerts at 50%, 75%, 100%.
- Credit costs (pricing.md): Production deploys 15 credits each; Compute (Functions, Agent Runners, Database) 10 credits per GB-hour; Server compute 3 credits per GB-hour; Bandwidth 20 credits per GB; Web requests 2 credits per 10k requests; AI inference 180 credits per $1 of model usage.
- Deploy Previews, branch deploys and failed deploys: 0 credits. Form submissions free.
- Build minutes: production deploys are "15 credits each ... build minutes no longer calculated" (how-credits-work). The pricing page has no build-minutes figure.
- Function invocations: credit plans bill functions by GB-hour, not per invocation; "requests to serverless functions" count as web requests (how-credits-work). Example from docs: 2.5 GB function running 37 min = 1.54 GB-hours = 15.4 credits (https://docs.netlify.com/build/functions/usage-and-billing.md).
- Free plan feature rows on pricing page: 1 concurrent build; Netlify Server 1 instance, 1 GB, 30-min requests; Functions log retention 24-hour history; Observability 1-day history; "Unlimited deploy previews"; Free plan "Limited to 1 free member". Rows "Environment variable customization" (per-scope) and "Custom deployment options for functions" show "Not included" for Free and Personal.
- New accounts since September 4, 2025 use credit-based plans; older accounts are Legacy (how-credits-work).

## Technical limitations

- Synchronous functions: 60 s max; streaming: 60 s and 20 MB; scheduled: 30 s; background: 15 min, 256 KB payload, no response to caller (configuration.md, api.md).
- Buffered payload 6 MB (about 4.5 MB effective for binary uploads).
- Functions are Node.js (TS/JS) or Go; one request per instance; no WebSockets; no guaranteed in-memory state (server.md comparison table).
- Memory/vCPU changes and region selection need Pro (credit-based Pro for memory). Env var scopes need Pro.
- `netlify.toml` env vars never reach functions; env changes need a redeploy.
- Scheduled functions run only on the published production deploy.
- Netlify Server: Node.js only, Early Access, does not serve requests alongside Next.js adapter projects, billed from day one for accounts created on or after 2026-12-16; Free = 1 instance.
- Free plan: 300 credits hard cap; when exceeded all projects pause until next cycle.
- API deploy rate limit 3/minute and 100/day.

## Architecture implications for HotelSync

Context checked in repo: backend is FastAPI (Python) with SQLAlchemy, Alembic and `redis` in `/home/user/HotelSync/backend/requirements.txt`; frontend is Next.js (`/home/user/HotelSync/frontend/package.json`).

- **No persistent FastAPI server on Netlify.** Inference: Functions are short-lived Node/Go handlers (60 s, no shared state) and Netlify Server is Node.js-only, so the Python FastAPI app cannot run as-is. Its endpoints must be re-implemented as TypeScript functions (or Next.js Route Handlers, which the adapter runs as a Function) that talk to Supabase.
- **No Redis.** Inference: no Redis service appears in the docs read; in-memory state is "Not guaranteed" in functions. Rate limiting can use `config.rateLimit`; caching/queues/sessions must move to Supabase (Postgres) or another managed service.
- **AI calls.** Make Claude calls only in server-side code (functions / route handlers). For chat-style UX, stream with a `ReadableStream`/SSE response, which must finish within 60 s and 20 MB. Inference: anything longer should become a background function that writes results to Supabase, with the UI polling or subscribing to Supabase for status.
- **Long jobs** (reports, bulk imports, AI batch agents): background functions (15 min, 202 immediately, automatic retries at +1 and +2 min, so handlers should be idempotent). Periodic jobs: scheduled functions (30 s limit). Inference: a scheduled function can enqueue work (DB row) and trigger a background function for anything over 30 s.
- **Secrets in Functions only.** `ANTHROPIC_API_KEY`, `SUPABASE_SERVICE_ROLE_KEY`, JWT secrets: set in the Netlify UI/CLI with "Contains secret values", never in `netlify.toml` and never with `NEXT_PUBLIC_`. Only the Supabase URL and anon key may be `NEXT_PUBLIC_` (Inference, based on the browser-exposure warning). Secret scanning will fail the build if a secret ends up in the bundle; this is useful as a guard.
- **Free-plan scope note.** Scopes per variable are Pro-only, so on Free every variable is visible to builds and functions. Inference: rely on "Contains secret values" plus no public prefix rather than scopes.
- **Credits.** Each production deploy costs 15 of 300 free credits. Inference: about 20 production deploys/month would use the whole Free budget even before traffic; prefer Deploy Previews (0 credits) for iteration and merge to production sparingly.

## Recommended implementation

1. Connect the GitHub repo with the Netlify GitHub App; production branch `main`; keep Deploy Previews on for PRs.
2. Put `netlify.toml` at the repo root (or set base directory to `frontend`), for example:

```toml
"$schema" = "https://open-api.netlify.com/netlify.schema.json"

[build]
  base = "frontend"
  command = "npm run build"
  publish = ".next"

[functions]
  directory = "netlify/functions"
  node_bundler = "esbuild"
```

   Inference: with `base = "frontend"`, the functions directory and publish path are relative to that base directory, as the docs say all paths are relative to the base directory. Verify on first deploy. Do not add the SPA `/* -> /index.html` rewrite for Next.js; it applies only to a Vite/SPA build.
3. Rely on the OpenNext adapter (unpinned) for Next.js; implement API endpoints as Next.js Route Handlers or as standalone `netlify/functions/*.mts` with `export const config = { path: "/api/..." }`.
4. AI endpoints: stream responses from a function (`text/event-stream`); move any agent run that can exceed 60 s to a background function (`background: true`) that persists progress/results in Supabase.
5. Housekeeping (night audit, reminder emails): scheduled functions with `schedule: "@daily"` etc., kept under 30 s or handing off to a background function.
6. Secrets: `netlify env:set ANTHROPIC_API_KEY ... --secret` (and Supabase service key) for production and deploy-preview contexts. Public config via `NEXT_PUBLIC_SUPABASE_URL` / `NEXT_PUBLIC_SUPABASE_ANON_KEY`. Redeploy after changes.
7. Security headers via `[[headers]]` for static assets; set headers in function/route responses for dynamic routes (custom headers don't apply to function responses).
8. Deploy status checks: `GET https://api.netlify.com/api/v1/sites/{site_id}/deploys` with a PAT, reading `state` (`ready` = live). Respect 500 req/min.
9. Local dev: `netlify dev` (Netlify CLI) for Next.js; use Deploy Previews to test scheduled functions with "Run now".

## Open questions and decisions

- Rewrite FastAPI endpoints as TypeScript functions/Route Handlers (Netlify-native) or host the Python API elsewhere and proxy `/api/*` with a `[[redirects]]` 200 rewrite? The brief favours Netlify + Supabase only.
- Use Netlify AI Gateway (auto-set `ANTHROPIC_API_KEY`, billed in credits at 180 credits per $1, which would quickly exhaust 300 Free credits) or the team's own Anthropic key as a secret? Inference: own key keeps Netlify credits for hosting.
- Is the account Free (300 credits) or Pro (scopes, memory, region `fra`/`dub` for EU data)? Is the account credit-based (created after 2025-09-04)?
- Netlify Server: skip, given Next.js projects cannot route to it, it is Early Access, and new accounts pay from day one.
- Which jobs need more than 60 s (AI agents, imports)? They need the background-function plus Supabase-status pattern.
- Exact full deploy `state` enum (error/building states) is unconfirmed (OpenAPI spec not reachable).

## Research blockers

- https://open-api.netlify.com/ (OpenAPI spec for the full deploy `state` enum and env var endpoints): blocked by the session network proxy (HTTP 403, host not allowed).
- These guessed doc URLs returned 404 (topic found elsewhere): `/build/functions/streams`, `/build/functions/limits`, `/build/functions/optional-configuration`, `/build/frameworks/frameworks-overview`. Limits come from `/build/functions/configuration` and streaming from `/build/functions/api`.
- The www.netlify.com/pricing HTML comparison table loses check-mark icons in text conversion, so "included" cells for Pro/Enterprise appear blank. Only explicit text values and "Not included" cells are reported above.
- Import lines (e.g. `import type { Config } from "@netlify/functions"`) are stripped in several `.md` page renderings. Snippets above are reproduced as rendered.
