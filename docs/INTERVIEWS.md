# Mandatory Pre-Build Agent Interviews

**Status:** The owner authorized Phase 3 on 2026-12-14. On the same day the owner pasted these prompts into the build session, and each project agent answered as a real subagent. The answers are saved in `docs/evidence/interviews/`. Screenshots of the conversation are the owner's to capture.

The interviews must be real conversations held by the owner in Claude Code, and the owner captures the screenshots. Nothing in this repository simulates them.

## How to run the interviews

1. Pull the branch that contains the agent team, then start a **new** Claude Code session in the repository root so the project subagents in `.claude/agents/` and the skills in `.claude/skills/` are loaded:

   ```bash
   git fetch origin claude/wizardly-newton-irlke2
   git checkout claude/wizardly-newton-irlke2
   claude
   ```

   In Claude Code on the web, start a new session on this repository and branch.
2. Optional: before interviewing, confirm the agents loaded by asking: `Which project subagents are available?`
3. Paste each prompt below exactly as written. Wait for the agent to finish, then take a screenshot that shows both the `@agent-…` prompt and the answer. Scroll and take more screenshots if the answer is long.
4. Save the screenshots, for example under `docs/evidence/interviews/` with names such as `01-software-architect-1.png`. Add a short summary to the log at the end of this file.

## Interview prompts

### 1. Software Architect (Rowan) — required

```text
@agent-software-architect Read the HotelSync research documents and expert roster. Draw the proposed application architecture, including the frontend, PWA service worker, Netlify Functions, Supabase, Open-Meteo, Claude API, GitHub, and automatic Netlify redeployment. Explain the folder structure, major architectural risks, and how those risks will be addressed.
```

### 2. API Integration Engineer (Miles) — required

```text
@agent-api-integration-engineer Call the Open-Meteo API for a demonstration hotel in South Florida. Show the exact request URL, a sample of the actual API response, the fields HotelSync will use, and how weather information will be displayed and used by the Concierge Agent.
```

> Miles needs network access to `api.open-meteo.com`. The "HotelSync" cloud environment created during Phase 1 allows that host. If you run Claude Code locally, normal internet access is enough.

### 3. Security Engineer (Vera) — required

```text
@agent-security-engineer HotelSync allows AI agents to access hotel information and allows development agents to propose application code changes. Explain how we prevent unauthorized access, cross-tenant data exposure, prompt injection, unauthorized GitHub commits, secret leakage, and excessive API spending. Explain every required environment variable.
```

### 4. PWA Engineer (Pip) — required

```text
@agent-pwa-mobile-engineer Explain exactly how HotelSync will become installable on iPhone and Android. Describe the manifest, service worker, offline fallback, caching strategy, and how sensitive hotel data will be protected.
```

### 5. Database Engineer (Ellis) — optional

```text
@agent-database-engineer Explain the proposed hotel database architecture and how we will prevent double bookings, maintain guest folios, and isolate data between different hotels.
```

## Decisions to raise during or after the interviews

These are open decisions that need the owner's input before Phase 3 (see `docs/DECISIONS.md`):

1. **ADR-002 — frontend framework.** Port the Next.js prototype to a Vite + React SPA (recommended), or keep Next.js on Netlify?
2. **ADR-008 — production branch.** Phase 3 needs this development branch merged into `main` before Netlify deploys from `main`. Merging requires your authorization, through a pull request or a direct merge.
3. **AI spending caps** for the demo (proposed: $5/day for development agents, $2/day for hotel agents). *Decided by the owner on 2026-12-14: US$0.50/day for development agents and US$0.25/day for hotel agents, with live AI off by default (ADR-013).*

## Interview log (filled in by the owner)

| # | Agent | Date | Screenshot files | Notes / follow-ups |
|---|---|---|---|---|
| 1 | Rowan (software-architect) | 2026-12-14 | [01-software-architect-rowan.md](evidence/interviews/01-software-architect-rowan.md) | Note: the answer was given after Phase 3 was built, so it describes the architecture as built and as planned |
| 2 | Miles (api-integration-engineer) | 2026-12-14 | [02-api-integration-engineer-miles.md](evidence/interviews/02-api-integration-engineer-miles.md) | Live Open-Meteo call: HTTP 200 at 09:27:39Z |
| 3 | Vera (security-engineer) | 2026-12-14 | [03-security-engineer-vera.md](evidence/interviews/03-security-engineer-vera.md) | Follow-ups: ADR-013 variable names and the SECURITY.md PII item, both fixed |
| 4 | Pip (pwa-mobile-engineer) | 2026-12-14 | [04-pwa-mobile-engineer-pip.md](evidence/interviews/04-pwa-mobile-engineer-pip.md) | Recommends network-first navigation with an offline.html fallback |
| 5 | Ellis (database-engineer) — optional | 2026-12-14 | [05-database-engineer-ellis.md](evidence/interviews/05-database-engineer-ellis.md) | Confirmed ADR-014 was not yet enforced; the fix is in Phase 4 |
