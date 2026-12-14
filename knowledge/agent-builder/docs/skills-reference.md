# Skills: format and loading

**Official source(s):**
- https://code.claude.com/docs/en/skills

**Date retrieved:** 2026-12-14  
**Prepared for:** Atlas (`agent-builder`)

## Relevant technical information

- Project skills: `.claude/skills/<name>/SKILL.md`. All frontmatter is optional; `description` is recommended; `name` defaults to the directory.
- Only descriptions are always in context; bodies load when invoked or preloaded via an agent's `skills` field.
- Keep SKILL.md under 500 lines; description + when_to_use truncated at 1,536 chars in the listing.
- `/reload-skills` if a new skill does not appear.

## Implementation guidance for HotelSync

- Each HotelSync skill has the 8 required sections and links to executed examples in knowledge folders.

## Known limitations

- Skill listing budget is ~1% of the context window; very many skills may be truncated in the listing.
