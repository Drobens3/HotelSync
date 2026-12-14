// Server-side unified diff (the model's own diff text is never used). LCS on the changed middle section
// after trimming the common prefix/suffix; if that middle is too large for the DP table, the middle is
// shown as a full removal + addition (still correct, just less compact).
const MAX_CELLS = 4_000_000;

type Op = { t: " " | "-" | "+"; line: string };

function splitLines(s: string): string[] {
  if (s === "") return [];
  const lines = s.split("\n");
  if (lines[lines.length - 1] === "") lines.pop();
  return lines;
}

function lcsOps(a: string[], b: string[]): Op[] {
  const n = a.length;
  const m = b.length;
  if (n * m > MAX_CELLS) return [...a.map((line) => ({ t: "-" as const, line })), ...b.map((line) => ({ t: "+" as const, line }))];
  const w = m + 1;
  const dp = new Uint32Array((n + 1) * w);
  for (let i = n - 1; i >= 0; i--) {
    for (let j = m - 1; j >= 0; j--) {
      dp[i * w + j] = a[i] === b[j] ? dp[(i + 1) * w + j + 1] + 1 : Math.max(dp[(i + 1) * w + j], dp[i * w + j + 1]);
    }
  }
  const ops: Op[] = [];
  let i = 0;
  let j = 0;
  while (i < n && j < m) {
    if (a[i] === b[j]) {
      ops.push({ t: " ", line: a[i] });
      i++;
      j++;
    } else if (dp[(i + 1) * w + j] >= dp[i * w + j + 1]) ops.push({ t: "-", line: a[i++] });
    else ops.push({ t: "+", line: b[j++] });
  }
  while (i < n) ops.push({ t: "-", line: a[i++] });
  while (j < m) ops.push({ t: "+", line: b[j++] });
  return ops;
}

export function diffOps(oldText: string, newText: string): Op[] {
  const a = splitLines(oldText);
  const b = splitLines(newText);
  let pre = 0;
  while (pre < a.length && pre < b.length && a[pre] === b[pre]) pre++;
  let suf = 0;
  while (suf < a.length - pre && suf < b.length - pre && a[a.length - 1 - suf] === b[b.length - 1 - suf]) suf++;
  return [
    ...a.slice(0, pre).map((line) => ({ t: " " as const, line })),
    ...lcsOps(a.slice(pre, a.length - suf), b.slice(pre, b.length - suf)),
    ...a.slice(a.length - suf).map((line) => ({ t: " " as const, line })),
  ];
}

/** Unified diff with `context` lines around each change. Empty string when nothing changed. */
export function unifiedDiff(oldText: string | null, newText: string, path: string, context = 3): string {
  const ops = diffOps(oldText ?? "", newText);
  const changed = ops.map((o, idx) => (o.t !== " " ? idx : -1)).filter((x) => x >= 0);
  if (changed.length === 0) return "";
  const out = [oldText === null ? "--- /dev/null" : `--- a/${path}`, `+++ b/${path}`];
  // Group change indexes into hunks.
  const hunks: [number, number][] = [];
  for (const c of changed) {
    const s = Math.max(0, c - context);
    const e = Math.min(ops.length - 1, c + context);
    const last = hunks[hunks.length - 1];
    if (last && s <= last[1] + 1) last[1] = Math.max(last[1], e);
    else hunks.push([s, e]);
  }
  // Line numbers before each op.
  const oldNo: number[] = [];
  const newNo: number[] = [];
  let o = 1;
  let n = 1;
  for (const op of ops) {
    oldNo.push(o);
    newNo.push(n);
    if (op.t !== "+") o++;
    if (op.t !== "-") n++;
  }
  for (const [s, e] of hunks) {
    const slice = ops.slice(s, e + 1);
    const oldLen = slice.filter((x) => x.t !== "+").length;
    const newLen = slice.filter((x) => x.t !== "-").length;
    const oldStart = oldLen === 0 ? oldNo[s] - 1 : oldNo[s];
    const newStart = newLen === 0 ? newNo[s] - 1 : newNo[s];
    out.push(`@@ -${oldStart},${oldLen} +${newStart},${newLen} @@`);
    for (const x of slice) out.push(`${x.t}${x.line}`);
  }
  return `${out.join("\n")}\n`;
}
