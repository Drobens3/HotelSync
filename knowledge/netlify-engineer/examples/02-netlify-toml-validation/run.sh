#!/usr/bin/env bash
cd "$(dirname "$0")"
echo "## proposed config"; python3 validate_toml.py netlify.example.toml; echo "exit=$?"
echo "## negative case: secret pasted into toml + SPA fallback first"
tmp=$(mktemp); trap 'rm -f $tmp' EXIT
{ printf '[build]\ncommand="npm run build"\npublish="dist"\n[build.environment]\nANTHROPIC_API_KEY = "placeholder"\n[functions]\ndirectory="netlify/functions"\n[[redirects]]\nfrom="/*"\nto="/index.html"\nstatus=200\n[[redirects]]\nfrom="/api/*"\nto="/.netlify/functions/:splat"\nstatus=200\n'; } > $tmp
python3 validate_toml.py $tmp | grep -E "FAIL|passed"; echo "exit=${PIPESTATUS[0]}"
