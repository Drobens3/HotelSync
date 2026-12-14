---
name: agent-orchestration
description: "Plan HotelSync work in dependency-ordered waves, run independent expert agents in parallel, pass outputs between them, and gate critical changes with security and QA peer review."
---

# Skill: Agent Orchestration

**Skill name:** `agent-orchestration`
**Used by:** Kai (`orchestrator`), Atlas (`agent-builder`)

## Purpose

Coordinate the 15 HotelSync development agents so independent work happens in parallel, dependent work waits only for its real inputs, and nothing critical ships without review.

## When to use it

- Planning any phase or multi-agent task.
- Deciding which agents to launch together.
- Resolving conflicting recommendations between agents.
- Recording agent contributions for the assignment evidence.

## Required practices

1. Write a wave plan before delegating: `Wave N: [agent → task (inputs → outputs)]`. A task belongs to the earliest wave in which all of its inputs exist.
2. Launch every task of a wave in the same message (parallel). Never serialize independent tasks.
3. Give each agent a self-contained brief: goal, exact input file paths, expected output paths, acceptance criteria, deadline wave.
4. Pass outputs forward by file path, not by paraphrase, so the next agent reads the primary artifact.
5. Run peer reviews in parallel as their own wave. Vera (security) and Quinn (QA) are mandatory reviewers for auth, RLS, money, agent tools, GitHub commit flow, deployment and secrets.
6. Resolve conflicts with evidence ranking: official docs > executed example > reasoned opinion. Record the result as an ADR in `docs/DECISIONS.md`.
7. Record in `docs/PROGRESS.md`: agents involved, which ran in parallel, dependencies, handoffs, review results.

## Implementation guidelines

- Typical HotelSync wave shape: (1) research/design — Rowan, Vera, Wren in parallel; (2) data + auth — Ellis, Sage; (3) features — Alex, Miles, Nova, Pip in parallel; (4) review — Vera, Quinn, Sable, Echo in parallel; (5) fixes, then commit.
- Cap a wave at the number of genuinely independent tasks; splitting one file between two agents creates merge conflicts.
- When an agent reports uncertainty, either schedule a verification task or surface it to the owner; do not silently accept it.

## Security considerations

- Never let an agent widen another agent's permissions.
- Do not pass secrets in briefs.
- Owner authorization checkpoints (e.g. the interview stage) cannot be skipped by the orchestrator.

## Validation checklist

- [ ] Every task has an owner, inputs, outputs and acceptance criteria.
- [ ] Independent tasks were launched in parallel.
- [ ] Critical changes have Vera + Quinn reviews recorded.
- [ ] PROGRESS.md and ASSIGNMENT_CHECKLIST.md updated.

## Relevant examples

- `knowledge/orchestrator/examples/01-wave-planner/` — computes waves from a dependency graph (executed).
- Wave plan for Phase 4 (reservations): Ellis schema → (Alex API ∥ Wren flow) → (Quinn tests ∥ Vera review).
