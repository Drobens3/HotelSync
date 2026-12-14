# Assignment Demonstration & Screenshot Checklist

Capture **real** screenshots yourself. Never use generated or edited images as evidence. Store them in `docs/evidence/` (create subfolders) and reference them from `docs/ASSIGNMENT_CHECKLIST.md`.

**Presenter script:** [DEMO_SCRIPT.md](DEMO_SCRIPT.md) gives the 12–15 minute order, the URL or command for each step, the requirement numbers it proves, and a Plan B for every step that needs the hosted site, a key or a token. Items marked "Functions host" below need `/api/*` to be served, which plain `npm run dev` does not do.

**Local screenshots (Quinn, Phase 9):** real screenshots taken from the local stack go to `docs/evidence/local-demo/`, indexed in [docs/evidence/local-demo/README.md](evidence/local-demo/README.md). Owner: confirm that index exists before the demo.

| # | Screenshot / evidence | How to capture | When available |
|---|---|---|---|
| 1 | Pre-build interview — Software Architect | New Claude Code session → prompt from `docs/INTERVIEWS.md` §1; screenshot prompt + answer (diagram visible) | Now. Agent answers are already saved in `docs/evidence/interviews/`; the screenshots are still needed |
| 2 | Pre-build interview — API Integration Engineer | Prompt §2; include the request URL and the real JSON response | Now |
| 3 | Pre-build interview — Security Engineer | Prompt §3; include the environment-variable explanation | Now |
| 4 | Pre-build interview — PWA Engineer | Prompt §4 | Now |
| 5 | (Optional) Database Engineer interview | Prompt §5 | Now |
| 6 | `.claude/agents/` and `.claude/skills/` on GitHub | Repository file browser on the branch | Now |
| 7 | A knowledge folder with executed example results | e.g. `knowledge/database-engineer/examples/01-double-booking-exclusion/README.md` on GitHub | Now |
| 8 | Live HotelSync Netlify URL — landing page | Browser on the production URL | Phase 8 |
| 9 | Hotel dashboard with real data + Open-Meteo weather widget | Signed-in dashboard | Dashboard: now (local). Weather widget: with the local Functions host (below), captured in [04-dashboard-weather.png](evidence/local-demo/04-dashboard-weather.png); live URL after Phase 8 |
| 10 | Reservation creation and guest check-in | Front desk workflow, before/after | Now (local) |
| 11 | Housekeeping task created automatically after check-out | Housekeeping board | Now (local) |
| 12 | Hotel operations agent interaction (e.g. Concierge weather answer) | `/hotel-agents` → pick Concierge → chat; for a write action, approve the proposal card. Needs the Functions host (below) | After the owner sets `ANTHROPIC_API_KEY` and `AI_USAGE_SIGNING_SECRET` in Netlify, stores the secret in Vault, and turns on `AI_LIVE_ENABLED=true` (this spends real money within the daily caps) |
| 13 | Development Agent Console with the agent list (super admin) | `/agents` | Local, after the super-admin promotion, with the Functions host (the agent list is served from `/api/dev-agents`; local Functions host below; captured in [12-console-agent-list.png](evidence/local-demo/12-console-agent-list.png)) |
| 14 | Individual development agent conversation (e.g. Sable) | Console chat | After `ANTHROPIC_API_KEY` is set |
| 15 | Proposed frontend change + **diff preview** | Console proposal view | After `ANTHROPIC_API_KEY` is set |
| 16 | **Approval** dialog/confirmation | Console approve step | After `ANTHROPIC_API_KEY` and `GITHUB_TOKEN` are set |
| 17 | Resulting **GitHub commit** (hash + URL) | Console result + GitHub commit page | After `GITHUB_TOKEN` is set |
| 18 | **Netlify redeployment** triggered by that commit | Netlify Deploys page showing the commit and state "Published" | Phase 8 |
| 19 | **Updated live application** showing the change | Browser on the production URL | Phase 8 |
| 20 | Mobile PWA installation (iPhone: Safari → Share → Add to Home Screen; Android: Chrome → Install app) | Phone screenshots of the install prompt and home-screen icon | After deploy (installation needs HTTPS) |
| 21 | Offline fallback | Airplane mode → open the installed app → offline page / indicator | After deploy |
| 22 | Non-admin user denied access to `/agents` | Sign in as a normal user | Now (local) |
| 23 | Test run results (Playwright report) | Terminal output or HTML report (`npx playwright test --trace off --reporter=html`) | Now (local) |
| 24 | Phase 10 operations screens: `/maintenance` (work order with assignee), `/inventory` (ledger after a receipt and usage), `/shifts` (roster and summary), `/reports` (forecast labelled as an estimate, analytics) | Signed in as owner or manager; `npm run dev` (these screens call Supabase directly, so the Functions host is not needed). Vera's UI review and Quinn's verification are done (PROGRESS Phase 10); staff labels show "Name · Role" (member directory); give demo accounts fictional names | Now (local). **No capture exists yet** |
| 25 | Hotel agent operations proposal (for example Max or Ivo) approved by a human | `/hotel-agents`: ask for a read (work orders or stock); for a write, the proposal card appears and an allowed role approves it. (Vera's re-review found the plain-text, human-readable approval card clean; SECURITY.md Phase 10) | After `ANTHROPIC_API_KEY` and `AI_LIVE_ENABLED=true` are set (real Claude calls are not verified). The Functions host (below) is needed. **No capture exists yet** |

## Running the demo locally
```bash
(nohup dockerd > /tmp/dockerd.log 2>&1 &)   # only in a container without a running Docker daemon
export DO_NOT_TRACK=1; npx supabase start -x realtime,storage-api,imgproxy,studio,edge-runtime,logflare,vector,supavisor,postgres-meta   # needs Docker
npx supabase db reset     # LOCAL database only: applies the migrations and erases local data
scripts/local-env.sh      # writes the git-ignored .env.local from the local stack
npm run dev               # UI at http://127.0.0.1:5173. Vite serves the SPA only; it does not serve /api/*
```

**Full-stack local command (verified by Quinn, 2026-12-14; `e2e/demo.spec.ts` 12/12 passed against it).** `npx netlify dev` cannot run here: its edge-functions layer downloads Deno, which the sandbox network blocks. So the project ships a small, dependency-free local Functions host:

```bash
npm run build
NODE_USE_ENV_PROXY=1 node scripts/dev-functions.mjs     # http://127.0.0.1:8888 — SPA + every /api/* function
```

It serves `dist/` with the SPA fallback and mounts each `netlify/functions/*.mts` at its `config.path`. It reads `.env.local` and deliberately **removes** `AI_LIVE_ENABLED`, `ANTHROPIC_API_KEY`, `AI_USAGE_SIGNING_SECRET`, `GITHUB_TOKEN` and `NETLIFY_API_TOKEN`, so live AI and GitHub are always off there. It is **not** Netlify: the `netlify.toml` headers are not applied (the build-time CSP meta is), and there are no edge functions. `NODE_USE_ENV_PROXY=1` is only needed behind a proxy, as in this sandbox. The automated demo run is `npx playwright test -c playwright.demo.config.ts --trace off`; add `DEMO_SCREENSHOTS=1` to recapture [evidence/local-demo/](evidence/local-demo/README.md).

1. Sign up. The confirmation email arrives in Mailpit (`http://127.0.0.1:54324`, see the root `README.md`). Then create a hotel with demo data.
2. To use the console, promote your account once with `supabase/manual/promote-super-admin.sql` (edit the email first). The script is written for the Supabase SQL Editor. Running it against the local database is not verified.
3. AI screens say live AI is switched off. That is the default and costs nothing. To demo real AI, the owner sets `ANTHROPIC_API_KEY` and `AI_USAGE_SIGNING_SECRET`, stores the same secret in Vault (`supabase/manual/set-ai-usage-signing-secret.sql`) and sets `AI_LIVE_ENABLED=true`. Spend stays within the daily caps ($0.50 for development agents, $0.25 for hotel agents). Never paste keys into chat or commit them.
