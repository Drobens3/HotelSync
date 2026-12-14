#!/usr/bin/env python3
"""Validate relative links in Markdown files (files and #anchors not checked for external URLs).
Usage: validate_docs.py [--external]  (external URL checks are optional and may be blocked by the network)."""
import re, subprocess, sys
from pathlib import Path
ROOT = Path(__file__).resolve().parent.parent
LINK = re.compile(r"\[[^\]]*\]\(([^)\s]+)\)")
files = [ROOT / f for f in subprocess.run(["git", "ls-files", "-co", "--exclude-standard", "*.md"], cwd=ROOT, capture_output=True, text=True).stdout.split()]
files = [f for f in files if f.exists() and "node_modules" not in f.parts]
broken, ext, total = [], set(), 0
for f in files:
    text = re.sub(r"```.*?```", "", f.read_text(errors="ignore"), flags=re.S)
    text = re.sub(r"`[^`\n]*`", "", text)  # ignore inline code spans
    for target in LINK.findall(text):
        total += 1
        if target.startswith(("http://", "https://")): ext.add(target); continue
        if target.startswith(("mailto:", "#")): continue
        path = (f.parent / target.split("#")[0]).resolve()
        if not path.exists(): broken.append(f"{f.relative_to(ROOT)} -> {target}")
print(f"markdown files: {len(files)}, links: {total}, external: {len(ext)}, broken internal: {len(broken)}")
for b in broken: print("BROKEN", b)
if "--external" in sys.argv:
    for u in sorted(ext):
        code = subprocess.run(["curl", "-sL", "-o", "/dev/null", "-w", "%{http_code}", "--max-time", "15", u], capture_output=True, text=True).stdout
        print(("OK  " if code.startswith(("2", "3")) else "WARN") + f" {code} {u}")
sys.exit(1 if broken else 0)
