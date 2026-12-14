#!/usr/bin/env python3
"""Run the worked examples in knowledge/<agent>/examples/<example>/ and record REAL results.

Each example folder has expected.json: {agent, agent_name, title, purpose, mode, expect[], limitations}.
mode: "shell" -> bash run.sh ; "postgres" -> run.sh as the postgres OS user ; "doc" -> not executable.
The README.md of each example is (re)generated with the actual output, exit code, timestamp and
PASSED/FAILED (PASSED only if every expected string appears in the real output).

Usage: python3 scripts/run_knowledge_examples.py [agent-id ...] [--no-run]
"""
import datetime, json, os, subprocess, sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
K = ROOT / "knowledge"
args = [a for a in sys.argv[1:] if not a.startswith("--")]
NO_RUN = "--no-run" in sys.argv


def run(folder, mode):
    sh = folder / "run.sh"
    if mode == "postgres" and os.geteuid() == 0:
        cmd = ["su", "postgres", "-c", f"bash {sh}"]
    else:
        cmd = ["bash", str(sh)]
    t0 = datetime.datetime.now(datetime.timezone.utc).strftime("%Y-%m-%d %H:%M UTC")
    try:
        p = subprocess.run(cmd, capture_output=True, text=True, timeout=300, cwd=str(ROOT))
        out, code = p.stdout + p.stderr, p.returncode
    except subprocess.TimeoutExpired:
        out, code = "TIMEOUT after 300 s", -1
    return t0, code, out.replace(str(ROOT), "<repo>")


def render(folder, meta):
    files = sorted(str(f.relative_to(folder)) for f in folder.rglob("*") if f.is_file() and f.name not in ("README.md",))
    L = [f"# Example: {meta['title']}", "", f"**Agent:** {meta['agent_name']} (`{meta['agent']}`)  ", f"**Purpose:** {meta['purpose']}", "",
         "**Files:** " + ", ".join(f"`{f}`" for f in files), ""]
    if meta["mode"] == "doc":
        L += ["## Execution", "", "**Not executed** — design/documentation artifact, not runnable code.", "", "## Limitations", "", meta["limitations"], ""]
        return L, "not executable"
    how = ("`su postgres -c \"bash run.sh\"` — needs a PostgreSQL superuser and an `hs_examples` database (override with `EXAMPLES_DATABASE_URL`)"
           if meta["mode"] == "postgres" else "`bash run.sh`")
    L += ["## How it was executed", "", f"- Command: {how} (or `python3 scripts/run_knowledge_examples.py {meta['agent']}`)",
          "- Environment: Claude Code cloud container — Linux, Node 22.23.5, Python 3, PostgreSQL 16.15, Playwright 1.63.0 + Chromium (as applicable)", "",
          "## Expected output", "", "Passes only if the real output contains every one of these strings:", ""]
    L += ["- `" + e.replace("\n", " ⏎ ") + "`" for e in meta["expect"]] + [""]
    if NO_RUN:
        prev = (folder / "README.md").read_text() if (folder / "README.md").exists() else ""
        keep = prev.split("## Actual output", 1)[1].split("## Limitations", 1)[0] if "## Actual output" in prev else "\n\n_Not yet recorded._\n\n"
        status = "PASSED" if "**PASSED**" in keep else "FAILED" if "**FAILED**" in keep else "not yet run"
        L += ["## Actual output" + keep.rstrip("\n"), ""]
    else:
        when, code, out = run(folder, meta["mode"])
        missing = [e for e in meta["expect"] if e not in out]
        status = "PASSED" if not missing else "FAILED"
        shown = out.strip().splitlines()
        if len(shown) > 90:
            shown = shown[:45] + [f"… ({len(shown) - 90} lines omitted) …"] + shown[-45:]
        L += ["## Actual output", "", f"Recorded automatically at **{when}** (exit code {code}):", "", "```text", *shown, "```", "",
              "## Result", "", f"**{status}**" + (f" — missing expected output: {missing}" if missing else " — every expected string was present in the real output."), ""]
    L += ["## Limitations", "", meta["limitations"], ""]
    return L, status


results = []
for exp in sorted(K.glob("*/examples/*/expected.json")):
    folder = exp.parent
    meta = json.loads(exp.read_text())
    if args and meta["agent"] not in args:
        continue
    lines, status = render(folder, meta)
    (folder / "README.md").write_text("\n".join(lines))
    results.append((meta["agent"], folder.name, status))
    print(f"{status:15} {meta['agent']}/{folder.name}", flush=True)
failed = [r for r in results if r[2] == "FAILED"]
print(f"{len(results)} examples: {sum(r[2] == 'PASSED' for r in results)} passed, {len(failed)} failed, "
      f"{sum(r[2] == 'not executable' for r in results)} not executable")
sys.exit(1 if failed else 0)
