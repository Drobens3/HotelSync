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
| 9 | Hotel dashboard with real data + Open-Meteo weather widget | Signed-in dashboard | Dashboard: now (local). Weather widget: needs the Functions host (TODO below); live URL after Phase 8 |
| 10 | Reservation creation and guest check-in | Front desk workflow, before/after | Now (local) |
| 11 | Housekeeping task created automatically after check-out | Housekeeping board | Now (local) |
| 12 | Hotel operations agent interaction (e.g. Concierge weather answer) | `/hotel-agents` → pick Concierge → chat; for a write action, approve the proposal card. Needs the Functions host (TODO below) | After the owner sets `ANTHROPIC_API_KEY` and `AI_USAGE_SIGNING_SECRET` in Netlify, stores the secret in Vault, and turns on `AI_LIVE_ENABLED=true` (this spends real money within the daily caps) |
| 13 | Development Agent Console with the agent list (super admin) | `/agents` | Local, after the super-admin promotion, with the Functions host (the agent list is served from `/api/dev-agents`; TODO below) |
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

## Running the demo locally
```bash
(nohup dockerd > /tmp/dockerd.log 2>&1 &)   # only in a container without a running Docker daemon
export DO_NOT_TRACK=1; npx supabase start -x realtime,storage-api,imgproxy,studio,edge-runtime,logflare,vector,supavisor,postgres-meta   # needs Docker
npx supabase db reset     # LOCAL database only: applies the migrations and erases local data
scripts/local-env.sh      # writes the git-ignored .env.local from the local stack
npm run dev               # UI at http://127.0.0.1:5173. Vite serves the SPA only; it does not serve /api/*
```

**TODO (Kai): full-stack local command not yet established.** The SPA and the `/api/*` Functions (weather, `/hotel-agents`, `/agents`) need a Functions host. `npx netlify dev` was removed from this page: the Netlify CLI is not a project dependency (`package.json` lists only `@netlify/functions`), and `docs/DEPLOYMENT.md` §8 records that `netlify dev` has not been run. Quinn is establishing the working command. An uncommitted candidate exists in the working tree, `scripts/dev-functions.mjs` (Quinn), with the header note `npm run build && node scripts/dev-functions.mjs`. It has **not** been verified by Echo. Add a command here only after it has been run and its output recorded.

1. Sign up. The confirmation email arrives in Mailpit (`http://127.0.0.1:54324`, see the root `README.md`). Then create a hotel with demo data.
2. To use the console, promote your account once with `supabase/manual/promote-super-admin.sql` (edit the email first). The script is written for the Supabase SQL Editor. Running it against the local database is not verified.
3. AI screens say live AI is switched off. That is the default and costs nothing. To demo real AI, the owner sets `ANTHROPIC_API_KEY` and `AI_USAGE_SIGNING_SECRET`, stores the same secret in Vault (`supabase/manual/set-ai-usage-signing-secret.sql`) and sets `AI_LIVE_ENABLED=true`. Spend stays within the daily caps ($0.50 for development agents, $0.25 for hotel agents). Never paste keys into chat or commit them.
