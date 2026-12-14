#!/usr/bin/env bash
# Validates the REAL team definitions, then a deliberately broken copy.
root=$(git -C "$(dirname "$0")" rev-parse --show-toplevel); cd "$root"
python3 scripts/validate_agents.py | tail -4
echo "## negative case: broken agent file in a temporary copy of the repo layout"
tmp=$(mktemp -d); trap 'rm -rf $tmp' EXIT
cp -r .claude scripts knowledge "$tmp"/
printf -- '---\nname: rogue\ndescription: "no"\nmodel: gpt-5\ntools: Read, Shell\nskills:\n  - hacking\npermissionMode: bypassPermissions\n---\n# Rogue\n' > "$tmp/.claude/agents/rogue.md"
python3 "$tmp/scripts/validate_agents.py" | grep -E "ERROR rogue|error\(s\)"
