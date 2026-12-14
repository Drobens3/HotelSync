#!/usr/bin/env bash
root=$(git -C "$(dirname "$0")" rev-parse --show-toplevel); cd "$root"
python3 scripts/build_skills_matrix.py && python3 scripts/build_skills_matrix.py --check && sed -n '7,12p' docs/agent-skills-matrix.md
