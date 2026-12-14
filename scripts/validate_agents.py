#!/usr/bin/env python3
"""Validate .claude/agents/*.md, .claude/skills/*/SKILL.md and knowledge/<agent-id>/ folders.

Checks (source: docs/research/claude-code.md):
  * frontmatter on line 1, parses as YAML, required name + description
  * name == filename stem, model is a documented alias, tools are known names
  * every listed skill exists; no permissionMode bypass
  * body contains the mandatory "## Before you answer" section and other required sections
  * knowledge/<agent-id>/ has README.md, docs/ (>=1 .md), examples/ (>=2 entries)
Requires PyYAML (pip install pyyaml). Exit code 1 on any error.
"""
import sys
from pathlib import Path
import yaml

ROOT = Path(__file__).resolve().parent.parent
MODELS = {"opus", "sonnet", "haiku", "fable", "inherit"}
TOOLS = {"Read", "Grep", "Glob", "Edit", "Write", "Bash", "WebFetch", "WebSearch", "Agent", "TodoWrite", "NotebookEdit", "Skill", "SendMessage"}
SECTIONS = ["## Before you answer", "## Role", "## Responsibilities", "## Authorized tools", "## Restrictions",
            "## Required knowledge", "## Collaboration rules", "## Expected deliverables", "## Review responsibilities"]


def frontmatter(path):
    text = path.read_text()
    if not text.startswith("---\n"):
        raise ValueError("frontmatter must start on line 1")
    fm, body = text[4:].split("\n---\n", 1)
    return yaml.safe_load(fm), body


def main():
    errors, agents = [], []
    skills = {p.parent.name for p in (ROOT / ".claude/skills").glob("*/SKILL.md")}
    for p in sorted((ROOT / ".claude/skills").glob("*/SKILL.md")):
        try:
            fm, _ = frontmatter(p)
            if fm.get("name") != p.parent.name: errors.append(f"{p}: skill name != directory")
            if not fm.get("description"): errors.append(f"{p}: missing description")
            if len(p.read_text().splitlines()) > 500: errors.append(f"{p}: over 500 lines")
        except Exception as e:  # noqa: BLE001
            errors.append(f"{p}: {e}")
    for p in sorted((ROOT / ".claude/agents").glob("*.md")):
        try:
            fm, body = frontmatter(p)
        except Exception as e:  # noqa: BLE001
            errors.append(f"{p}: {e}"); continue
        aid = p.stem; agents.append((aid, fm))
        if fm.get("name") != aid: errors.append(f"{aid}: name '{fm.get('name')}' != filename")
        if not fm.get("description"): errors.append(f"{aid}: missing description")
        if fm.get("model") not in MODELS: errors.append(f"{aid}: invalid model {fm.get('model')}")
        tools = [t.strip() for t in str(fm.get("tools", "")).split(",") if t.strip()]
        if unknown := set(tools) - TOOLS: errors.append(f"{aid}: unknown tools {sorted(unknown)}")
        for s in fm.get("skills") or []:
            if s not in skills: errors.append(f"{aid}: skill '{s}' does not exist")
        if not fm.get("skills"): errors.append(f"{aid}: no skills assigned")
        if fm.get("permissionMode") == "bypassPermissions": errors.append(f"{aid}: bypassPermissions is forbidden")
        for sec in SECTIONS:
            if sec not in body: errors.append(f"{aid}: missing section '{sec}'")
        k = ROOT / "knowledge" / aid
        if not (k / "README.md").is_file(): errors.append(f"{aid}: knowledge/{aid}/README.md missing")
        if not list((k / "docs").glob("*.md")): errors.append(f"{aid}: knowledge/{aid}/docs/ has no notes")
        if len([e for e in (k / "examples").glob("*") if e.is_dir()]) < 2: errors.append(f"{aid}: fewer than 2 examples")
    used = {s for _, fm in agents for s in fm.get("skills") or []}
    for s in sorted(skills - used): errors.append(f"skill '{s}' is not assigned to any agent")
    print(f"agents: {len(agents)}  skills: {len(skills)}")
    for aid, fm in agents:
        print(f"  {aid:32} {fm.get('model'):7} skills={len(fm.get('skills') or [])} tools={fm.get('tools')}")
    for e in errors: print("ERROR", e)
    print("OK — all checks passed" if not errors else f"{len(errors)} error(s)")
    return 1 if errors else 0


if __name__ == "__main__":
    sys.exit(main())
