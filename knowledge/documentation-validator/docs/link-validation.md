# Link validation approach

**Official source(s):**
- https://github.github.com/gfm/#links

**Date retrieved:** 2026-12-14  
**Prepared for:** Echo (`documentation-validator`)

## Relevant technical information

- Markdown inline links `[text](target)`; relative targets resolve from the file's directory.

## Implementation guidance for HotelSync

- Validate relative links offline; check external links optionally with `--external`.

## Known limitations

- The GFM spec URL itself was not fetched in this session (host not on the allowlist); the validator was tested by execution.
