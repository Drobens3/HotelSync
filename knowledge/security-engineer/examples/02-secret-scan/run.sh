#!/usr/bin/env bash
# The "leaky" fixture is generated at runtime (random strings shaped like keys) so that
# nothing secret-shaped is ever committed to the repository.
cd "$(dirname "$0")"
tmp=$(mktemp -d); trap 'rm -rf "$tmp"' EXIT
python3 -c "
import random,string; r=random.Random(7); rs=lambda n:''.join(r.choice(string.ascii_letters+string.digits) for _ in range(n))
open('$tmp/leaky_config.ts','w').write('const a = \"sk-ant-'+rs(40)+'\";\nconst g = \"ghp_'+rs(36)+'\";\n')"
echo "## leaky fixture (expect 2 findings, exit 1)"; python3 secret_scan.py "$tmp/leaky_config.ts" | sed "s|$tmp|<tmp>|"; echo "exit=${PIPESTATUS[0]}"
echo "## clean fixture (expect 0 findings, exit 0)"; python3 secret_scan.py fixtures/clean_config.ts; echo "exit=$?"
echo "## whole repository, git-tracked files (expect 0 findings)"
root=$(git rev-parse --show-toplevel); (cd "$root" && python3 knowledge/security-engineer/examples/02-secret-scan/secret_scan.py); echo "exit=$?"
