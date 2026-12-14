#!/usr/bin/env python3
"""Compute parallel waves from a task dependency graph (Kahn's algorithm by levels)."""
TASKS = {  # Phase 4 (core hotel management) example plan: task -> (agent, dependencies)
    "schema: reservations/rooms/folios": ("Ellis", []),
    "check-in flow design": ("Wren", []),
    "weather service": ("Miles", []),
    "auth helper for functions": ("Sage", []),
    "reservation + front desk API": ("Alex", ["schema: reservations/rooms/folios", "auth helper for functions"]),
    "front desk UI": ("Alex", ["reservation + front desk API", "check-in flow design"]),
    "visual polish": ("Sable", ["front desk UI"]),
    "dashboard weather widget": ("Alex", ["weather service", "auth helper for functions"]),
    "security review": ("Vera", ["reservation + front desk API", "dashboard weather widget"]),
    "QA e2e tests": ("Quinn", ["front desk UI", "dashboard weather widget"]),
    "docs + link check": ("Echo", ["security review", "QA e2e tests", "visual polish"]),
}
def waves(tasks):
    done, out = set(), []
    while len(done) < len(tasks):
        ready = [t for t, (_, deps) in tasks.items() if t not in done and all(d in done for d in deps)]
        if not ready: raise SystemExit(f"cycle detected among: {set(tasks) - done}")
        out.append(ready); done |= set(ready)
    return out
for i, w in enumerate(waves(TASKS), 1):
    print(f"Wave {i} (parallel x{len(w)}): " + "; ".join(f"{TASKS[t][0]} → {t}" for t in w))
try:
    waves({"a": ("X", ["b"]), "b": ("Y", ["a"])})
except SystemExit as e:
    print("Cycle check:", e)
