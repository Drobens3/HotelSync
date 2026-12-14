# Example: Generate the skills matrix

**Agent:** Atlas (`agent-builder`)  
**Purpose:** Generate docs/agent-skills-matrix.md from agent frontmatter and verify it is up to date.

**Files:** `expected.json`, `run.sh`

## How it was executed

- Command: `bash run.sh` (or `python3 scripts/run_knowledge_examples.py agent-builder`)
- Environment: Claude Code cloud container — Linux, Node 22.23.5, Python 3, PostgreSQL 16.15, Playwright 1.63.0 + Chromium (as applicable)

## Expected output

Passes only if the real output contains every one of these strings:

- `24 skills x 15 agents`
- `matrix up to date`

## Actual output

Recorded automatically at **2026-12-14 12:27 UTC** (exit code 0):

```text
wrote docs/agent-skills-matrix.md: 24 skills x 15 agents
matrix up to date
| Skill | Kai | Atlas | Rowan | Miles | Vera | Nova | Pip | Sable | Wren | Quinn | Finn | Sage | Ellis | Alex | Echo | Agents |
|---|:-:|:-:|:-:|:-:|:-:|:-:|:-:|:-:|:-:|:-:|:-:|:-:|:-:|:-:|:-:|:-:|
| [`accessibility`](../.claude/skills/accessibility/SKILL.md) |  |  |  |  |  |  | ● | ● | ● | ● |  |  |  |  |  | 4 |
| [`agent-building`](../.claude/skills/agent-building/SKILL.md) |  | ● |  |  |  |  |  |  |  |  |  |  |  |  |  | 1 |
| [`agent-orchestration`](../.claude/skills/agent-orchestration/SKILL.md) | ● | ● |  |  |  |  |  |  |  |  |  |  |  |  |  | 2 |
| [`apple-human-interface-guidelines`](../.claude/skills/apple-human-interface-guidelines/SKILL.md) |  |  |  |  |  |  |  | ● | ● |  |  |  |  |  |  | 2 |
```

## Result

**PASSED** — every expected string was present in the real output.

## Limitations

Requires PyYAML.
