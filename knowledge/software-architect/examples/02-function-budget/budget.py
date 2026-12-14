#!/usr/bin/env python3
"""Check planned operations against Netlify Free-plan limits from docs/research/netlify.md (retrieved 2026-12-14)."""
LIMITS = {"sync_s": 60, "background_s": 15 * 60, "buffered_mb": 6, "streamed_mb": 20, "background_payload_kb": 256}
CREDITS = {"monthly": 300, "prod_deploy": 15}
OPS = [  # (operation, kind, est. seconds, est. response MB)
    ("dashboard metrics query", "sync", 1.5, 0.05),
    ("weather (cache miss)", "sync", 1.0, 0.01),
    ("hotel agent chat turn (streamed)", "stream", 25, 0.1),
    ("dev agent chat turn (streamed)", "stream", 40, 0.2),
    ("dev agent code proposal (large context)", "sync", 95, 0.3),
    ("dev agent code proposal (background)", "background", 95, 0.3),
]
for name, kind, sec, mb in OPS:
    limit_s = LIMITS["background_s"] if kind == "background" else LIMITS["sync_s"]
    limit_mb = LIMITS["streamed_mb"] if kind == "stream" else LIMITS["buffered_mb"]
    ok = sec <= limit_s * 0.8 and mb <= limit_mb   # keep 20% headroom
    print(f"{'OK  ' if ok else 'FAIL'} {name:42} {kind:10} {sec:>5}s/{limit_s}s  {mb}MB/{limit_mb}MB")
deploys = CREDITS["monthly"] // CREDITS["prod_deploy"]
print(f"Free plan: {CREDITS['monthly']} credits/month ÷ {CREDITS['prod_deploy']} per production deploy = at most {deploys} deploys/month "
      "(before bandwidth/compute) → batch console commits; avoid redeploy loops.")
