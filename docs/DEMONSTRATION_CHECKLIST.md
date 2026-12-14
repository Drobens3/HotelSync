# Assignment Demonstration & Screenshot Checklist

Capture **real** screenshots yourself. Never use generated or edited images as evidence. Store them in `docs/evidence/` (create subfolders) and reference them from `docs/ASSIGNMENT_CHECKLIST.md`.

| # | Screenshot / evidence | How to capture | When available |
|---|---|---|---|
| 1 | Pre-build interview — Software Architect | New Claude Code session → prompt from `docs/INTERVIEWS.md` §1; screenshot prompt + answer (diagram visible) | Now |
| 2 | Pre-build interview — API Integration Engineer | Prompt §2; include the request URL and the real JSON response | Now |
| 3 | Pre-build interview — Security Engineer | Prompt §3; include the environment-variable explanation | Now |
| 4 | Pre-build interview — PWA Engineer | Prompt §4 | Now |
| 5 | (Optional) Database Engineer interview | Prompt §5 | Now |
| 6 | `.claude/agents/` and `.claude/skills/` on GitHub | Repository file browser on the branch | Now |
| 7 | A knowledge folder with executed example results | e.g. `knowledge/database-engineer/examples/01-double-booking-exclusion/README.md` on GitHub | Now |
| 8 | Live HotelSync Netlify URL — landing page | Browser on the production URL | Phase 8 |
| 9 | Hotel dashboard with real data + Open-Meteo weather widget | Signed-in dashboard | Phase 4 |
| 10 | Reservation creation and guest check-in | Front desk workflow, before/after | Phase 4 |
| 11 | Housekeeping task created automatically after check-out | Housekeeping board | Phase 4 |
| 12 | Hotel operations agent interaction (e.g. Concierge weather answer) | `/hotel-agents/concierge` chat | Phase 5 |
| 13 | Development Agent Console with the agent list (super admin) | `/agents` | Phase 6 |
| 14 | Individual development agent conversation (e.g. Sable) | Console chat | Phase 6 |
| 15 | Proposed frontend change + **diff preview** | Console proposal view | Phase 6 |
| 16 | **Approval** dialog/confirmation | Console approve step | Phase 6 |
| 17 | Resulting **GitHub commit** (hash + URL) | Console result + GitHub commit page | Phase 6 |
| 18 | **Netlify redeployment** triggered by that commit | Netlify Deploys page showing the commit and state "Published" | Phase 8 |
| 19 | **Updated live application** showing the change | Browser on the production URL | Phase 8 |
| 20 | Mobile PWA installation (iPhone: Safari → Share → Add to Home Screen; Android: Chrome → Install app) | Phone screenshots of the install prompt and home-screen icon | Phase 7 |
| 21 | Offline fallback | Airplane mode → open the installed app → offline page / indicator | Phase 7 |
| 22 | Non-admin user denied access to `/agents` | Sign in as a normal user | Phase 6 |
| 23 | Test run results (Playwright report) | Terminal output or HTML report | Phase 8 |
