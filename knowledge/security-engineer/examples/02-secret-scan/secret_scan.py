#!/usr/bin/env python3
"""Scan files for likely secrets before committing. Usage: secret_scan.py [paths...]
With no paths, scans all git-tracked files plus staged changes."""
import re, subprocess, sys
from pathlib import Path

PATTERNS = {
    "anthropic_key": re.compile(r"sk-ant-[A-Za-z0-9_\-]{20,}"),
    "github_classic_pat": re.compile(r"ghp_[A-Za-z0-9]{36}"),
    "github_fine_grained_pat": re.compile(r"github_pat_[A-Za-z0-9_]{60,}"),
    "supabase_secret_key": re.compile(r"sb_secret_[A-Za-z0-9_\-]{20,}"),
    "private_key_block": re.compile(r"-----BEGIN (?:RSA |EC |OPENSSH )?PRIVATE KEY-----"),
    "jwt_like": re.compile(r"eyJ[A-Za-z0-9_-]{20,}\.eyJ[A-Za-z0-9_-]{20,}\.[A-Za-z0-9_-]{20,}"),
}
ALLOW = re.compile(r"(placeholder|example|dummy|xxxx|your-)", re.I)

def scan(path: Path):
    try:
        text = path.read_text(errors="ignore")
    except (IsADirectoryError, FileNotFoundError):
        return []
    hits = []
    for n, line in enumerate(text.splitlines(), 1):
        for name, rx in PATTERNS.items():
            m = rx.search(line)
            if m and not ALLOW.search(line):
                hits.append((str(path), n, name, m.group(0)[:12] + "…"))
    return hits

if __name__ == "__main__":
    paths = [Path(p) for p in sys.argv[1:]] or [Path(p) for p in subprocess.run(
        ["git", "ls-files"], capture_output=True, text=True, check=True).stdout.split()]
    hits = [h for p in paths for h in scan(p)]
    for h in hits:
        print("SECRET? %s:%d %s %s" % h)
    print(f"scanned {len(paths)} files, {len(hits)} finding(s)")
    sys.exit(1 if hits else 0)
