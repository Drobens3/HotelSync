#!/usr/bin/env python3
"""Check that the paths the university assignment requires exist (docs/ASSIGNMENT_CHECKLIST.md)."""
import sys
from pathlib import Path
ROOT = Path(__file__).resolve().parent.parent
AGENTS = ["orchestrator", "agent-builder", "software-architect", "api-integration-engineer", "security-engineer", "agent-console-engineer",
          "pwa-mobile-engineer", "ui-designer-apple-liquid-glass", "ux-designer-apple-hig", "qa-engineer", "netlify-engineer",
          "supabase-auth-engineer", "database-engineer", "full-stack-engineer", "documentation-validator"]
PHASE2 = [".claude/agents", ".claude/skills", "knowledge", "docs", "docs/README.md", "docs/expert-roster.md", "docs/agent-brains.md",
          "docs/agent-skills-matrix.md", "docs/ASSIGNMENT_CHECKLIST.md", "docs/DECISIONS.md", "docs/PROGRESS.md", "CLAUDE.md", "README.md", ".env.example"]
PHASE2 += [f".claude/agents/{a}.md" for a in AGENTS] + [f"knowledge/{a}/README.md" for a in AGENTS]
LATER = ["netlify.toml", "supabase/manual/promote-super-admin.sql", "public/manifest.webmanifest", "netlify/functions", "supabase/migrations",
         "docs/ARCHITECTURE.md", "docs/SECURITY.md", "docs/DATABASE.md", "docs/API.md", "docs/AI_AGENTS.md", "docs/DEPLOYMENT.md", "docs/ROADMAP.md"]
missing = [p for p in PHASE2 if not (ROOT / p).exists()]
for p in PHASE2: print(("OK      " if (ROOT / p).exists() else "MISSING ") + p)
for p in LATER: print(("OK      " if (ROOT / p).exists() else "PLANNED ") + p + "  (later phase)")
print(f"required now: {len(PHASE2) - len(missing)}/{len(PHASE2)} present; later-phase paths reported, not enforced")
sys.exit(1 if missing else 0)
