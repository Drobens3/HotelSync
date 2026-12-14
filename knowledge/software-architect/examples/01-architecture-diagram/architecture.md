# Proposed HotelSync architecture (Phase 3+ target)

```mermaid
flowchart LR
  subgraph Browser["Browser / installed PWA"]
    UI["React SPA (Vite)"]
    SW["Service worker<br/>static shell + public pages only"]
  end
  subgraph Netlify["Netlify"]
    CDN["Static hosting + headers"]
    FN["TypeScript Functions<br/>/api/* (auth guard, validation, RLS-scoped queries)"]
    BG["Background functions<br/>long AI jobs (≤15 min)"]
  end
  subgraph Supabase["Supabase"]
    AUTH["Auth: email/password + Google"]
    DB[("PostgreSQL + RLS")]
  end
  OM["Open-Meteo API"]
  CL["Claude API"]
  GH["GitHub REST API<br/>Drobens3/HotelSync"]

  UI -- "sign in (publishable key)" --> AUTH
  UI -- "Bearer access token" --> FN
  SW -. "cache static assets" .- CDN
  FN -- "user JWT → RLS" --> DB
  FN -- "server-side, cached" --> OM
  FN -- "ANTHROPIC_API_KEY (secret)" --> CL
  BG --> CL
  FN -- "approved proposal only<br/>GITHUB_TOKEN (secret)" --> GH
  GH -- "push to production branch" --> Netlify
```

Trust boundaries: Browser ↔ Functions (untrusted input, token verified), Functions ↔ third parties (secrets only here), Functions ↔ DB (RLS as second line of defense).
