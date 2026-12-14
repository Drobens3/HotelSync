// Content security validation for Development Agent Console proposals (Vera finding M5).
//
// WHY: allow-listed .tsx files (src/components/{dashboard,marketing,weather}/*.tsx and two pages) are bundled
// into the SPA and run same-origin with the signed-in user's Supabase session. A malicious or prompt-injected
// proposal could read the session token and send it elsewhere. Before this module, human diff review was the
// only control. Owner decision 2026-12-14: .tsx/.md/.json stay editable "with strict path restrictions,
// security validation, diff previews, and mandatory human approval".
//
// WHAT: deny-by-default static checks on the proposed full file content, per file type:
//   - code (.ts/.tsx/.js/.jsx/.mjs/.cjs/.mts/.cts): no network/exfiltration APIs, no dynamic code, no access to
//     browser globals/storage/cookies/session, no HTML/script injection sinks, no absolute or protocol-relative
//     URLs (except a tiny list of href-only attribution links), no common string obfuscation gadgets, and
//     imports restricted to react, clsx, lucide-react, the allow-listed component folders and src/components/ui.
//   - .json: must parse, size/depth/node limits, no package-manager/npm keys, no dangerous URL schemes or HTML.
//   - .md: no raw script/iframe/object/embed/form/style/... tags, no inline event handlers, no javascript:/
//     vbscript: anywhere, no data:/file:/blob: link destinations.
//   - anything else: refused (the console only supports these types).
//
// LIMITS (be honest): this is a defence-in-depth layer, NOT a sandbox and NOT a full parser. It scans raw text
// with conservative regular expressions and, since 2026-12-14, a fail-closed TS/TSX tokenizer (code view without
// comments/strings/JSX text, computed-member-key checks, template-literal glue checks). False positives are
// expected and accepted. Static checks cannot be complete: a variable key built at runtime from innocuous data
// (e.g. picking characters by index and joining them with a space-free helper we did not anticipate) used as
// `obj[k]` on an ordinary object can still reach `constructor` -> Function -> global scope. Mandatory super_admin review of the server-computed diff, the "executable code" warning in
// the UI, the path allow-list, the secret scan and single-use hash-bound approval all remain required.
// Changes to this file need Vera's review (it is console security code; it must also never be console-editable:
// netlify/** is denied by the path allow-list).
import { posix } from "node:path";

/** Per-file cap so one bad file cannot hide the reasons for the others (handlers cap the total list too). */
const MAX_REASONS_PER_FILE = 6;

export type ContentKind = "code" | "json" | "markdown" | "unsupported";

const CODE_EXT = /\.(tsx|ts|jsx|js|mjs|cjs|mts|cts)$/i;

export function contentKind(path: string): ContentKind {
  if (CODE_EXT.test(path)) return "code";
  if (/\.json$/i.test(path)) return "json";
  if (/\.md$/i.test(path)) return "markdown";
  return "unsupported";
}

/** True when the file is bundled and executed in the browser (UI shows "Contains executable code"). */
export const isExecutableCode = (path: string): boolean => contentKind(path) === "code";

// ------------------------------------------------------------------ helpers
function lineOf(text: string, index: number): number {
  let n = 1;
  for (let i = 0; i < index && i < text.length; i++) if (text.charCodeAt(i) === 10) n++;
  return n;
}

interface Rule {
  re: RegExp; // must have the "g" flag (first match position is reported)
  reason: string;
}

function applyRules(text: string, rules: readonly Rule[], out: string[]) {
  for (const r of rules) {
    r.re.lastIndex = 0;
    const m = r.re.exec(text);
    if (m) out.push(`line ${lineOf(text, m.index)}: ${r.reason}`);
  }
}

/** Decode HTML numeric/common named entities and %XX, then drop whitespace/control chars and lowercase. */
function normaliseUrl(value: string): string {
  let v = value
    .replace(/&#x([0-9a-f]+);?/gi, (_, h: string) => String.fromCodePoint(Math.min(parseInt(h, 16), 0x10ffff)))
    .replace(/&#(\d+);?/g, (_, d: string) => String.fromCodePoint(Math.min(parseInt(d, 10), 0x10ffff)))
    .replace(/&colon;/gi, ":")
    .replace(/&(tab|newline);/gi, "");
  try {
    v = decodeURIComponent(v);
  } catch {
    v = v.replace(/%([0-9a-f]{2})/gi, (_, h: string) => String.fromCharCode(parseInt(h, 16)));
  }
  // eslint-disable-next-line no-control-regex
  return v.replace(/[\s\u0000-\u001f\u007f-\u009f\u200b-\u200f\u2028\u2029\ufeff]+/g, "").toLowerCase();
}

const DANGEROUS_SCHEME = /^(javascript|vbscript|data|file|blob|filesystem):/;

// ------------------------------------------------------------------ code (.ts/.tsx/...)

/**
 * Href-only documentation links that code may contain, matched only as an exact href="URL" / href={"URL"}
 * attribute. Kept tiny on purpose:
 *  - https://open-meteo.com/ : the CC BY 4.0 attribution link Open-Meteo requires (CLAUDE.md, ADR weather).
 *  - https://creativecommons.org/licenses/by/4.0/ : the licence that attribution refers to.
 * A plain link navigates the user's tab only on click and carries no data from the page.
 */
export const ALLOWED_DOC_LINKS: readonly string[] = ["https://open-meteo.com/", "https://creativecommons.org/licenses/by/4.0/"];

/** Bare module specifiers code may import. react-dom is deliberately NOT allowed: React 19's react-dom exports
 * preinit/preload/preconnect (preinit(url, {as: "script"}) loads a script) and createPortal/flushSync are not
 * needed by presentational components. */
export const ALLOWED_PACKAGES: readonly string[] = ["react", "clsx", "lucide-react"];

/** Relative imports must resolve to one of these (extension optional, only .tsx accepted). */
const ALLOWED_LOCAL_MODULE = /^src\/components\/(dashboard|marketing|weather)\/[\w-]+$/;
/** Small, reviewed shared UI modules (presentational only, no data access). */
export const SAFE_SHARED_MODULES: readonly string[] = ["src/components/ui"];
/** Never importable, not even type-only (clear message even though they would fail the allow rules anyway). */
const SENSITIVE_MODULE = /(^|\/)(supabase|auth\w*|devConsole|hotelAgents|pwa|sw|registerSW|env)(\/|\.|$)/i;

const CODE_RULES: readonly Rule[] = [
  // network / exfiltration
  { re: /\bfetch\b/g, reason: "network request API `fetch` is not allowed; components must receive data through props" },
  { re: /\bXMLHttpRequest\b/g, reason: "network API `XMLHttpRequest` is not allowed" },
  { re: /\bWebSocket(Stream)?\b/g, reason: "network API `WebSocket` is not allowed" },
  { re: /\bEventSource\b/g, reason: "network API `EventSource` is not allowed" },
  { re: /\bsendBeacon\b/g, reason: "network API `navigator.sendBeacon` is not allowed" },
  { re: /\bpostMessage\b/g, reason: "cross-window messaging (`postMessage`) is not allowed" },
  { re: /\b(WebTransport|RTCPeerConnection|RTCDataChannel|BroadcastChannel|MessageChannel)\b/g, reason: "network/channel APIs (WebTransport, WebRTC, BroadcastChannel, MessageChannel) are not allowed" },
  { re: /\b(Shared)?Worker\b|\bserviceWorker\b|\bimportScripts\b/g, reason: "workers and service workers are not allowed" },
  { re: /worklet\b/gi, reason: "worklets are not allowed" },
  { re: /\b(Image|Audio|FontFace)\b|\bnew\s+Request\b/g, reason: "`Image`/`Audio`/`FontFace`/`new Request` can issue network requests and are not allowed" },
  { re: /\b(preinit|preinitModule|preload|preloadModule|preconnect|prefetchDNS)\b/g, reason: "resource hint APIs (preinit/preload/preconnect) can load scripts and are not allowed" },
  // dynamic code execution
  { re: /\beval\b/g, reason: "`eval` is not allowed" },
  { re: /\bFunction\b/g, reason: "the `Function` constructor (`new Function`) is not allowed" },
  { re: /\bconstructor\b/g, reason: "`constructor` access is not allowed (it reaches the Function constructor)" },
  { re: /__proto__|\bprototype\b|\b(get|set)PrototypeOf\b|\bdefineProperty\b|\bReflect\b|\bProxy\b/g, reason: "prototype/reflection APIs are not allowed" },
  { re: /\bimport\s*\(/g, reason: "dynamic `import()` is not allowed" },
  { re: /\bimport\s*\.\s*meta\b/g, reason: "`import.meta` (including import.meta.glob/env) is not allowed" },
  { re: /\brequire\s*\(/g, reason: "`require()` is not allowed" },
  { re: /\bset(Timeout|Interval)\s*\(\s*(?!\(|function\b|async\b|[\w$]+\s*=>)/g, reason: "setTimeout/setInterval must be called with an inline arrow function (a string argument is evaluated as code)" },
  // DOM / HTML injection sinks
  { re: /\bdangerouslySetInnerHTML\b/g, reason: "`dangerouslySetInnerHTML` is not allowed" },
  { re: /\b(innerHTML|outerHTML|insertAdjacentHTML|createContextualFragment|DOMParser)\b|\.\s*write(ln)?\s*\(/g, reason: "raw HTML injection APIs (innerHTML, document.write, DOMParser) are not allowed" },
  { re: /\bcreateElement\b/g, reason: "`createElement` is not allowed (use JSX with literal lowercase elements)" },
  { re: /["'`]\s*(script|iframe|object|embed|frame|frameset|applet|portal|base|meta|link|style|form)\s*["'`]/gi, reason: "string literals naming script/iframe/object/embed/base/meta/link/style/form elements are not allowed" },
  { re: /srcdoc/gi, reason: "`srcDoc` is not allowed" },
  { re: /<\s*(script|iframe|object|embed|frame|frameset|applet|portal|base|meta|style|noscript|template)\b/gi, reason: "script/iframe/object/embed/base/meta/style elements are not allowed" },
  { re: /<\s*(link|form)\b|\bformAction\b/g, reason: "`<link>` and `<form>`/formAction elements are not allowed (they can load or submit to other URLs)" },
  { re: /\burl\s*\(/gi, reason: "CSS `url()` is not allowed (it loads resources)" },
  { re: /\b(ownerDocument|defaultView|contentWindow|contentDocument|getRootNode|opener)\b|\.\s*view\b/g, reason: "DOM escape hatches (ownerDocument, defaultView, event.view, opener) reach `window` and are not allowed" },
  // globals, storage, cookies, session
  { re: /\b(window|globalThis|document|navigator|localStorage|sessionStorage|indexedDB|caches|cookieStore)\b/g, reason: "browser globals (window, globalThis, document, navigator, localStorage, sessionStorage, indexedDB) are not allowed" },
  { re: /\bcookies?\b/gi, reason: "cookie access is not allowed" },
  { re: /\b(self|top|parent|frames)\s*(\?\.|\.|\[)/g, reason: "global window aliases (self, top, parent, frames) are not allowed" },
  // `location` is checked on the code view (CODE_VIEW_RULES) and as a literal computed key (checkComputedAccess),
  // so UI copy such as "Prime location" in strings/JSX text is not refused.
  { re: /(?<!(\.|\?\.)\s*)\bopen\s*\(/g, reason: "`window.open` / global `open()` is not allowed" },
  { re: /\bhistory\s*\.\s*(push|replace)State\b/g, reason: "`history.pushState/replaceState` is not allowed" },
  { re: /\bprocess\s*\.\s*env\b/g, reason: "`process.env` is not allowed" },
  { re: /\b(supabase|access_?token|refresh_?token|getSession|onAuthStateChange)\b/gi, reason: "session/auth access (supabase, access/refresh tokens, getSession) is not allowed" },
  // obfuscation gadgets
  { re: /\\u[0-9a-fA-F{]|\\x[0-9a-fA-F]/g, reason: "\\u/\\x escape sequences are not allowed (use the literal character)" },
  { re: /&#/g, reason: "numeric HTML entities are not allowed in code (use the literal character)" },
  { re: /\b(atob|btoa|unescape|escape|decodeURI|decodeURIComponent)\s*\(|\bfromCharCode\b|\bfromCodePoint\b/g, reason: "string decoding helpers (atob, unescape, fromCharCode, ...) are not allowed" },
  { re: /\btoString\s*\(\s*\d/g, reason: "number-base `toString(n)` string building is not allowed" },
  { re: /["'`]\s*\+\s*["'`]/g, reason: "concatenating string literals is not allowed (write the string in one piece)" },
  { re: /\.\s*join\s*\(\s*(["'`])\1\s*\)/g, reason: "`.join(\"\")` string building is not allowed" },
  { re: /\]\s*(\?\.\s*)?\(|\]\s*\.\s*(call|apply|bind)\b|\]\s*`/g, reason: "calling the result of a computed member access (`obj[key](...)`) is not allowed" },
  { re: /^\s*\/\/\/\s*</gm, reason: "triple-slash directives are not allowed" },
];

const URL_RULES: readonly Rule[] = [
  { re: /\b[a-z][a-z0-9+.-]*\s*:\s*\/\//gi, reason: "absolute URLs are not allowed in code (only the documented attribution links, as an exact href)" },
  { re: /\b(https?|wss?|ftp|file|blob|filesystem)\s*:/gi, reason: "absolute URLs are not allowed in code (only the documented attribution links, as an exact href)" },
  { re: /\b(javascript|vbscript)\s*:/gi, reason: "`javascript:`/`vbscript:` URLs are not allowed" },
  { re: /["'`(]\s*data\s*:/gi, reason: "`data:` URLs are not allowed" },
  { re: /["'`(=]\s*[/\\]\s*[/\\]/g, reason: "protocol-relative URLs (`//host`) are not allowed" },
];

const STATIC_IMPORT = /^[ \t]*import\s+(type\s+)?(?:[\w$]+\s*,?\s*)?(?:\{[^}]*\}|\*\s*as\s+[\w$]+)?\s*from\s*(["'])([^"'\n]*)\2/gm;
const SIDE_EFFECT_IMPORT = /^[ \t]*import\s*(["'])([^"'\n]*)\1/gm;
const REEXPORT = /^[ \t]*export\s+(type\s+)?(?:\*(?:\s+as\s+[\w$]+)?|\{[^}]*\})\s*from\s*(["'])([^"'\n]*)\2/gm;

function checkSpecifier(fromPath: string, spec: string, typeOnly: boolean): string | null {
  if (!/^[\w@./-]+$/.test(spec)) return `import "${spec.slice(0, 60)}" has characters that are not allowed (no ?query, !loader or spaces)`;
  if (!spec.startsWith(".")) {
    return ALLOWED_PACKAGES.includes(spec) ? null : `import "${spec.slice(0, 60)}" is not allowed (allowed packages: ${ALLOWED_PACKAGES.join(", ")})`;
  }
  const resolved = posix.normalize(posix.join(posix.dirname(fromPath), spec));
  if (SENSITIVE_MODULE.test(resolved) || !resolved.startsWith("src/")) return `import "${spec.slice(0, 60)}" resolves to ${resolved.slice(0, 80)}, which is never importable from console-edited code`;
  if (typeOnly) return null; // `import type` is erased at compile time: no runtime code is loaded
  const bare = resolved.replace(/\.tsx$/, "");
  if (/\.[^/]*$/.test(bare)) return `import "${spec.slice(0, 60)}" must point to a .tsx component (no other file types)`;
  if (SAFE_SHARED_MODULES.includes(bare) || ALLOWED_LOCAL_MODULE.test(bare)) return null;
  return `import "${spec.slice(0, 60)}" resolves to ${resolved.slice(0, 80)}; only src/components/{dashboard,marketing,weather}/ and ${SAFE_SHARED_MODULES.join(", ")} are importable (use \`import type\` for types)`;
}

function checkImports(path: string, text: string, out: string[]) {
  const starts = new Set<number>();
  const fromPositions = new Set<number>();
  const visit = (re: RegExp, specGroup: number, typeGroup: number | null) => {
    re.lastIndex = 0;
    let m: RegExpExecArray | null;
    while ((m = re.exec(text))) {
      const stmt = m[0];
      starts.add(m.index + stmt.search(/\S/));
      const fromIdx = stmt.search(/\bfrom\s*["']/);
      if (fromIdx >= 0) fromPositions.add(m.index + fromIdx);
      const problem = checkSpecifier(path, m[specGroup], typeGroup !== null && !!m[typeGroup]);
      if (problem) out.push(`line ${lineOf(text, m.index)}: ${problem}`);
    }
  };
  visit(STATIC_IMPORT, 3, 1);
  visit(SIDE_EFFECT_IMPORT, 2, null);
  visit(REEXPORT, 3, 1);
  // Every `import` keyword and every `from "..."` must belong to a statement checked above.
  for (const m of text.matchAll(/\bimport\b/g)) {
    // `export ... from` statements are tracked separately; an `import` keyword elsewhere is unrecognised.
    if (!starts.has(m.index)) {
      out.push(`line ${lineOf(text, m.index)}: \`import\` used outside a recognised top-of-line static import statement`);
      break;
    }
  }
  for (const m of text.matchAll(/\bfrom\s*["'`]/g)) {
    if (!fromPositions.has(m.index)) {
      out.push(`line ${lineOf(text, m.index)}: unrecognised module reference \`from "..."\` (write imports one per statement at the start of a line)`);
      break;
    }
  }
}

// ------------------------------------------------------------------ code tokenizer (Vera bypass PoCs 2026-12-14)
//
// A conservative, fail-closed tokenizer for TS/TSX. It produces a "code view" of the file with the same length
// (so line numbers stay correct) in which comments, string literal contents, template literal text, regular
// expression bodies and JSX text are replaced by spaces. Template `${...}` expressions, JSX `{...}` expressions
// and JSX attribute names stay visible. Rules that would hit ordinary UI copy ("Prime location", "top floor")
// run on this view; rules about names hidden inside strings run on the raw text or on the collected literals.
// Anything the tokenizer does not understand (unterminated strings/comments/templates/regex, unbalanced braces,
// malformed JSX, `<T,>` generic arrows) refuses the file instead of guessing.

/** Words after which an expression starts (so `/` begins a regex and `<` begins JSX). */
const EXPR_KEYWORDS = new Set([
  "return", "typeof", "case", "do", "else", "in", "of", "new", "delete", "void", "throw", "yield", "await",
  "instanceof", "export", "default", "extends", "const", "let", "var", "as", "satisfies", "keyof", "readonly", "is",
  "import", "from", "type", "interface",
]);
const MAX_JSX_DEPTH = 100;

interface CodeScan {
  /** Same length as the input; comments, string/template text, regex bodies and JSX text blanked. */
  code: string;
  /** String literal, JSX attribute string, regex and template text contents (template parts joined). */
  literals: { index: number; text: string }[];
  /** Problems detected while tokenising (template literal tricks). */
  issues: { index: number; reason: string }[];
  /** Set when the file could not be tokenised; the file is then refused. */
  error: { index: number; reason: string } | null;
}

// Plain fields (no constructor parameter properties, enums or namespaces): this module must stay loadable by
// `node --experimental-strip-types`, which the live scripts use.
class ScanError extends Error {
  readonly index: number;
  readonly reason: string;
  constructor(index: number, reason: string) {
    super(reason);
    this.index = index;
    this.reason = reason;
  }
}

class Tokenizer {
  i = 0;
  prev = "";
  readonly out: string[];
  readonly literals: CodeScan["literals"] = [];
  readonly issues: CodeScan["issues"] = [];
  private static readonly NAME = /[A-Za-z_$][\w$.:-]*/y;
  private static readonly ATTR = /[A-Za-z_$][\w$:-]*/y;

  private readonly s: string;

  constructor(s: string) {
    this.s = s;
    this.out = s.split("");
  }

  private fail(index: number, reason: string): never {
    throw new ScanError(index, reason);
  }

  private blank(from: number, to: number) {
    for (let k = from; k < to; k++) if (this.out[k] !== "\n") this.out[k] = " ";
  }

  private exprAllowed(): boolean {
    const p = this.prev;
    return p === "" || /^[(,=:[!&|?{};+\-*%<>~^]$/.test(p) || EXPR_KEYWORDS.has(p);
  }

  private skipWs() {
    while (this.i < this.s.length && /\s/.test(this.s[this.i])) this.i++;
  }

  /** JavaScript/TypeScript code until EOF, or until the unmatched `}` when `untilBrace` (left at that `}`). */
  js(untilBrace: boolean) {
    const s = this.s;
    let depth = 0;
    while (this.i < s.length) {
      const c = s[this.i];
      if (/\s/.test(c)) {
        this.i++;
        continue;
      }
      if (c === "/" && s[this.i + 1] === "/") {
        const nl = s.indexOf("\n", this.i);
        const end = nl < 0 ? s.length : nl;
        this.blank(this.i, end);
        this.i = end;
        continue;
      }
      if (c === "/" && s[this.i + 1] === "*") {
        const end = s.indexOf("*/", this.i + 2);
        if (end < 0) this.fail(this.i, "unterminated block comment");
        this.blank(this.i, end + 2);
        this.i = end + 2;
        continue;
      }
      if (c === '"' || c === "'") {
        this.string(c);
        this.prev = '"';
        continue;
      }
      if (c === "`") {
        if (/^[\w$)\].]+$/.test(this.prev) && !EXPR_KEYWORDS.has(this.prev)) {
          this.issues.push({ index: this.i, reason: "tagged template literals (for example String.raw`...`) are not allowed" });
        }
        this.template();
        this.prev = '"';
        continue;
      }
      if (c === "/" && this.exprAllowed()) {
        this.regex();
        this.prev = '"';
        continue;
      }
      if (c === "<" && this.exprAllowed() && /[A-Za-z>]/.test(s[this.i + 1] ?? "")) {
        this.jsxElement(0);
        this.prev = ")";
        continue;
      }
      if (c === "{") {
        depth++;
        this.prev = "{";
        this.i++;
        continue;
      }
      if (c === "}") {
        if (depth === 0) {
          if (untilBrace) return;
          this.fail(this.i, "unbalanced `}`");
        }
        depth--;
        this.prev = "}";
        this.i++;
        continue;
      }
      if (/[\w$]/.test(c)) {
        let j = this.i;
        while (j < s.length && /[\w$]/.test(s[j])) j++;
        this.prev = s.slice(this.i, j);
        this.i = j;
        continue;
      }
      this.prev = c;
      this.i++;
    }
    if (untilBrace) this.fail(this.i, "unclosed `{ ... }` expression");
  }

  private string(q: string) {
    const s = this.s;
    const start = this.i;
    let j = start + 1;
    for (;;) {
      if (j >= s.length || s[j] === "\n") this.fail(start, "unterminated string literal");
      if (s[j] === "\\") {
        j += 2;
        continue;
      }
      if (s[j] === q) break;
      j++;
    }
    this.literals.push({ index: start, text: s.slice(start + 1, j) });
    this.blank(start + 1, j);
    this.i = j + 1;
  }

  private template() {
    const s = this.s;
    const start = this.i;
    const parts: string[] = [];
    this.i++;
    let partStart = this.i;
    for (;;) {
      if (this.i >= s.length) this.fail(start, "unterminated template literal");
      const c = s[this.i];
      if (c === "\\") {
        this.i += 2;
        continue;
      }
      if (c === "`") {
        parts.push(s.slice(partStart, this.i));
        this.blank(partStart, this.i);
        this.i++;
        break;
      }
      if (c === "$" && s[this.i + 1] === "{") {
        parts.push(s.slice(partStart, this.i));
        this.blank(partStart, this.i);
        this.i += 2;
        const saved = this.prev;
        this.prev = "{";
        this.js(true);
        this.i++; // the closing `}`
        this.prev = saved;
        partStart = this.i;
        continue;
      }
      this.i++;
    }
    this.literals.push({ index: start, text: parts.join("") });
    // parts.length - 1 interpolations; parts[k] is the text before interpolation k, parts[k+1] the text after it.
    for (let k = 0; k < parts.length - 1; k++) {
      const before = parts[k].slice(-1);
      const after = parts[k + 1].slice(0, 1);
      if (/[\w$]/.test(before) || /[\w$]/.test(after)) {
        this.issues.push({ index: start, reason: "a template literal interpolation glued to letters or digits (`${a}bc`) is not allowed (it builds identifiers such as `${x}tch`); separate it with a space or punctuation, and pass numeric styles as numbers" });
        break;
      }
      if (k + 1 < parts.length - 1 && parts[k + 1] === "") {
        this.issues.push({ index: start, reason: "adjacent template literal interpolations (`${a}${b}`) are not allowed (they assemble names and URLs)" });
        break;
      }
    }
  }

  private regex() {
    const s = this.s;
    const start = this.i;
    let j = start + 1;
    let inClass = false;
    for (;;) {
      if (j >= s.length || s[j] === "\n") this.fail(start, "unterminated regular expression (or an ambiguous `/`)");
      const c = s[j];
      if (c === "\\") {
        j += 2;
        continue;
      }
      if (c === "[") inClass = true;
      else if (c === "]") inClass = false;
      else if (c === "/" && !inClass) break;
      j++;
    }
    this.literals.push({ index: start, text: s.slice(start + 1, j) });
    this.blank(start + 1, j);
    j++;
    while (j < s.length && /[a-z]/i.test(s[j])) j++;
    this.i = j;
  }

  /** Expression container `{ ... }` inside JSX; `this.i` is at `{`. */
  private jsxExpression() {
    this.i++;
    this.prev = "{";
    this.js(true);
    this.i++;
  }

  private jsxElement(depth: number) {
    if (depth > MAX_JSX_DEPTH) this.fail(this.i, "JSX nested too deeply");
    const s = this.s;
    const start = this.i;
    this.i++; // `<`
    if (s[this.i] === ">") {
      this.i++;
      this.jsxChildren("", depth);
      return;
    }
    Tokenizer.NAME.lastIndex = this.i;
    const nm = Tokenizer.NAME.exec(s);
    if (!nm) this.fail(start, "malformed JSX tag");
    this.i += nm[0].length;
    for (;;) {
      this.skipWs();
      if (this.i >= s.length) this.fail(start, "unclosed JSX tag");
      const c = s[this.i];
      if (c === "/" && s[this.i + 1] === ">") {
        this.i += 2;
        return;
      }
      if (c === ">") {
        this.i++;
        this.jsxChildren(nm[0], depth);
        return;
      }
      if (c === "{") {
        this.jsxExpression();
        continue;
      }
      Tokenizer.ATTR.lastIndex = this.i;
      const an = Tokenizer.ATTR.exec(s);
      if (!an) this.fail(this.i, "unexpected character in a JSX tag");
      this.i += an[0].length;
      this.skipWs();
      if (s[this.i] !== "=") continue;
      this.i++;
      this.skipWs();
      const v = s[this.i];
      if (v === '"' || v === "'") {
        const end = s.indexOf(v, this.i + 1);
        if (end < 0) this.fail(this.i, "unterminated JSX attribute string");
        this.literals.push({ index: this.i, text: s.slice(this.i + 1, end) });
        this.blank(this.i + 1, end);
        this.i = end + 1;
      } else if (v === "{") {
        this.jsxExpression();
      } else if (v === "<") {
        this.jsxElement(depth + 1);
      } else {
        this.fail(this.i, "malformed JSX attribute value");
      }
    }
  }

  private jsxChildren(name: string, depth: number) {
    const s = this.s;
    let textStart = this.i;
    for (;;) {
      if (this.i >= s.length) this.fail(textStart, "unclosed JSX element");
      const c = s[this.i];
      if (c === "<") {
        this.blank(textStart, this.i);
        if (s[this.i + 1] === "/") {
          const end = s.indexOf(">", this.i);
          if (end < 0 || s.slice(this.i + 2, end).trim() !== name) this.fail(this.i, "mismatched JSX closing tag");
          this.i = end + 1;
          return;
        }
        this.jsxElement(depth + 1);
        textStart = this.i;
        continue;
      }
      if (c === "{") {
        this.blank(textStart, this.i);
        this.jsxExpression();
        textStart = this.i;
        continue;
      }
      this.i++;
    }
  }
}

function scanCode(content: string): CodeScan {
  const t = new Tokenizer(content);
  try {
    t.js(false);
    return { code: t.out.join(""), literals: t.literals, issues: t.issues, error: null };
  } catch (e) {
    if (!(e instanceof ScanError)) throw e;
    return { code: t.out.join(""), literals: t.literals, issues: t.issues, error: { index: e.index, reason: e.reason } };
  }
}

/** Roots on which computed access with a variable key is refused (DOM nodes, events, globals, built-ins). */
const SUSPICIOUS_ROOTS = new Set([
  "current", "target", "currentTarget", "nativeEvent", "srcElement", "relatedTarget", "view", "this", "window", "document",
  "globalThis", "self", "top", "parent", "frames", "opener", "navigator", "location", "history", "Object", "Reflect",
  "Function", "Array", "String", "Number", "Boolean", "Symbol", "Math", "JSON", "Promise", "React", "Intl", "Date",
  "RegExp", "Error", "Map", "Set", "WeakMap", "WeakSet", "Iterator",
]);

/** Property names refused as literal computed keys (`w["location"]`, `x['open']`). */
const FORBIDDEN_LITERAL_KEYS = /^(location|open|top|parent|self|frames|opener|window|document|globalThis|ownerDocument|defaultView|view|target|currentTarget|nativeEvent|current|cookie|href|src|assign|replace|reload|navigator|history|\w*Storage|indexedDB|caches|fetch|eval|Function|constructor|prototype|__proto__|call|apply|bind)$/;

/**
 * Computed member access `obj[key]`. Allowed keys: nothing (`T[]`), an integer, a plain string/template literal
 * without interpolation (its text is scanned by the raw rules), or a simple identifier / dotted property path
 * (optionally `+/- integer`). Literal keys naming navigation/window/DOM properties are refused. A variable key is additionally refused on suspicious roots, on the result of
 * another computed access, a call, a cast or a non-null assertion.
 */
function checkComputedAccess(code: string, raw: string, out: string[]) {
  for (let p = 0; p < code.length; p++) {
    if (code[p] !== "[") continue;
    let q = p - 1;
    while (q >= 0 && /\s/.test(code[q])) q--;
    if (q < 0) continue;
    const pc = code[q];
    let rootWord = "";
    let member: boolean;
    if (pc === "]" || pc === ")") member = true;
    else if (pc === "." && code[q - 1] === "?") {
      member = true;
      let r = q - 2;
      while (r >= 0 && /\s/.test(code[r])) r--;
      let w = r;
      while (w >= 0 && /[\w$]/.test(code[w])) w--;
      rootWord = code.slice(w + 1, r + 1);
    } else if (pc === "!") member = q > 0 && /[\w$)\]]/.test(code[q - 1]);
    else if (/[\w$]/.test(pc)) {
      let r = q;
      while (r >= 0 && /[\w$]/.test(code[r])) r--;
      rootWord = code.slice(r + 1, q + 1);
      member = !EXPR_KEYWORDS.has(rootWord);
    } else member = false;
    if (!member) continue;
    let d = 0;
    let e = p;
    for (; e < code.length; e++) {
      if (code[e] === "[") d++;
      else if (code[e] === "]" && --d === 0) break;
    }
    const key = code.slice(p + 1, e).trim();
    const literalKey = key === "" || /^\d+$/.test(key) || /^(["'`])\s*\1$/.test(key);
    if (literalKey) {
      const keyText = raw.slice(p + 1, e).trim().replace(/^["'`]|["'`]$/g, "").trim();
      if (FORBIDDEN_LITERAL_KEYS.test(keyText)) {
        out.push(`line ${lineOf(code, p)}: computed member access with the literal key \`${keyText}\` is not allowed`);
        return;
      }
      continue;
    }
    const simpleKey = /^[A-Za-z_$][\w$]*(\s*\??\.\s*[A-Za-z_$][\w$]*)*(\s*[-+]\s*\d+)?$/.test(key);
    if (!simpleKey) {
      out.push(`line ${lineOf(code, p)}: computed member access with a built key (template literal, concatenation, call or expression) is not allowed; use a literal or a plain variable`);
      return;
    }
    if (pc === "]" || pc === ")" || pc === "!") {
      out.push(`line ${lineOf(code, p)}: computed member access with a variable key on the result of another computed access, a call, a cast or a non-null assertion is not allowed`);
      return;
    }
    if (SUSPICIOUS_ROOTS.has(rootWord)) {
      out.push(`line ${lineOf(code, p)}: computed member access with a variable key on \`${rootWord}\` (DOM node, event, global or built-in) is not allowed`);
      return;
    }
  }
}

/** Rules applied to the code view (comments, strings, template text, regex bodies and JSX text removed). */
const CODE_VIEW_RULES: readonly Rule[] = [
  { re: /\blocation\b/g, reason: "`location` is not allowed anywhere in code (it reaches navigation: location.href, location.assign, w.location)" },
  { re: /\bopen\s*\(/g, reason: "`open(` / `.open(` is not allowed (window.open, document.open)" },
  { re: /\bObject\s*(\?\.|\.)\s*(keys|entries|values|getOwnPropertyNames|getOwnPropertyDescriptors?|getOwnPropertySymbols|getPrototypeOf)\b|\bObject\s*(\?\.\s*)?\[/g, reason: "property enumeration/reflection (`Object.keys/entries/values/getOwnPropertyNames/getOwnPropertyDescriptor(s)`) is not allowed" },
  { re: /\bfor\s*\(\s*(const|let|var)\s+[\w$]+\s+in\b/g, reason: "`for...in` property enumeration is not allowed" },
  { re: /(?<!\.\s*)\b(self|top|parent|frames|opener|window|globalThis|document|ownerDocument|defaultView)\b(?!\s*:(?!:))|\?\s*(self|top|parent|frames|opener)\s*:/g, reason: "window aliases (self, top, parent, frames, opener, globalThis, ownerDocument, defaultView) are not allowed as identifiers" },
  { re: /\b\w*Storage\b/g, reason: "`Storage` (localStorage/sessionStorage) is not allowed" },
  { re: /\bthis\b/g, reason: "`this` is not allowed (use function components and props)" },
  { re: /\bany\b|\bas\s+unknown\b/g, reason: "type-system escapes (`any`, `as unknown`) are not allowed in console-edited code" },
  { re: /\b(useRef|createRef|forwardRef|useImperativeHandle|findDOMNode|cloneElement|Children)\b|\bref\s*[=:]/g, reason: "refs (useRef, ref=, forwardRef, cloneElement) are not allowed: a DOM node reaches `window` and the session" },
  { re: /\b(currentTarget|nativeEvent|srcElement|relatedTarget|composedPath|parentElement|parentNode|offsetParent|getRootNode)\b|\btarget\b(?!\s*=)/g, reason: "event targets and DOM traversal (event.target, currentTarget, nativeEvent, parentNode) are not allowed: they reach `window`" },
  { re: /\.\s*(concat|replace|replaceAll|split|reverse|substr|substring|charAt|charCodeAt|codePointAt|padStart|padEnd|repeat|normalize)\s*\(|\bString\s*(\?\.|\.)\s*raw\b/g, reason: "string-building helpers (concat, replace, split, reverse, substring, charAt, padStart, repeat, String.raw) are not allowed" },
  { re: /["'`]\s*\+(?![+=])|(?<![+])\+\s*["'`]|\+=\s*["'`]/g, reason: "concatenating strings with `+` is not allowed (use one literal, or a template literal with separated interpolations)" },
  { re: /\b(src|href|srcSet|action|formAction|poster|ping|xlinkHref)\s*=\s*\{?\s*`[^`]*\$\{/g, reason: "URL attributes built from a template literal with interpolations (`href={`...${x}`}`) are not allowed" },
  { re: /\.\s*(src|href|action|srcset|data|cookie|domain)\s*=(?!=)/g, reason: "assigning DOM URL/cookie properties (`.src =`, `.href =`) is not allowed" },
];

/** Raw-text rules for names that are typically hidden inside strings or template text. */
const RAW_NAME_RULES: readonly Rule[] = [
  { re: /auth-token/gi, reason: "the Supabase session storage key (`-auth-token`) is not allowed" },
  { re: /\bsb-/gi, reason: "Supabase storage key prefixes (`sb-`) are not allowed" },
  { re: /[\w$}]Storage\b/g, reason: "`Storage` (localStorage/sessionStorage, also assembled as `${x}Storage`) is not allowed" },
  { re: /@ts-(ignore|expect-error|nocheck)/g, reason: "TypeScript suppression comments (@ts-ignore/@ts-expect-error/@ts-nocheck) are not allowed" },
  { re: /\.\s*join\s*\((?!\s*(["'])[^"'\n]*\s[^"'\n]*\1\s*\))/g, reason: "`.join(...)` is only allowed with a literal separator that contains whitespace (`.join(\" \")`)" },
];

/** Lower-cased substrings refused inside any string/template/regex literal (catches `"xfetchx".slice(1, -1)`). */
const LITERAL_SUBSTRINGS: readonly string[] = [
  "fetch", "constructor", "prototype", "__proto__", "ownerdocument", "defaultview", "globalthis", "localstorage",
  "sessionstorage", "auth-token", "sendbeacon", "xmlhttprequest", "websocket", "eventsource", "postmessage",
  "indexeddb", "cookie", "innerhtml", "outerhtml", "supabase", "access_token", "refresh_token",
];

function checkTokens(content: string, out: string[]) {
  const scan = scanCode(content);
  if (scan.error) {
    out.push(`line ${lineOf(content, scan.error.index)}: code could not be tokenised safely (${scan.error.reason}); write plain TSX`);
    return;
  }
  for (const issue of scan.issues) out.push(`line ${lineOf(content, issue.index)}: ${issue.reason}`);
  applyRules(scan.code, CODE_VIEW_RULES, out);
  checkComputedAccess(scan.code, content, out);
  for (const lit of scan.literals) {
    const squashed = lit.text.replace(/\s+/g, "").toLowerCase();
    const hit = LITERAL_SUBSTRINGS.find((w) => squashed.includes(w));
    if (hit) {
      out.push(`line ${lineOf(content, lit.index)}: string literals containing \`${hit}\` are not allowed`);
      break;
    }
  }
}

function checkCode(path: string, content: string): string[] {
  const out: string[] = [];
  applyRules(content, CODE_RULES, out);
  checkTokens(content, out);
  applyRules(content, RAW_NAME_RULES, out);
  // Remove only the exact allow-listed href attributes, then look for any remaining URL.
  let withoutDocLinks = content;
  for (const u of ALLOWED_DOC_LINKS) {
    for (const form of [`href="${u}"`, `href='${u}'`, `href={"${u}"}`, `href={'${u}'}`]) withoutDocLinks = withoutDocLinks.split(form).join('href=""');
  }
  applyRules(withoutDocLinks, URL_RULES, out);
  // Whitespace/escape-obfuscated script URLs ("java\tscript:").
  const squashed = content.replace(/\\[tnrvfb0]|[\s"'`+]/g, "").toLowerCase();
  if (/(javascript|vbscript):/.test(squashed) && !out.some((r) => r.includes("javascript:"))) out.push("`javascript:`/`vbscript:` URL (obfuscated with whitespace or escapes) is not allowed");
  checkImports(path, content, out);
  return out;
}

// ------------------------------------------------------------------ .json
export const JSON_LIMITS = { bytes: 50_000, depth: 12, nodes: 5_000, stringChars: 5_000 } as const;

/** Keys that turn a JSON file into package-manager or tool configuration, or enable prototype pollution. */
const FORBIDDEN_JSON_KEYS = new Set(
  [
    "scripts", "dependencies", "devDependencies", "peerDependencies", "optionalDependencies", "bundledDependencies", "bundleDependencies",
    "overrides", "resolutions", "workspaces", "packageManager", "engines", "bin", "exports", "imports",
    "publishConfig", "pnpm", "__proto__", "constructor", "prototype",
  ].map((k) => k.toLowerCase()),
);
/** Tool/config file names that must never be created even under an allow-listed folder. */
const FORBIDDEN_JSON_NAMES = /^(package|package-lock|npm-shrinkwrap|tsconfig[\w.-]*|jsconfig|\.?babelrc|\.?eslintrc|netlify|vercel|renovate|manifest|deno|bunfig|composer)\.json$/i;
const HTML_IN_DATA = /<\s*\/?\s*(script|iframe|object|embed|frame|applet|form|base|meta|link|style|svg)\b|\bon[a-z]+\s*=|\bjavascript\s*:|\bvbscript\s*:/i;

function checkJson(path: string, content: string): string[] {
  const out: string[] = [];
  if (FORBIDDEN_JSON_NAMES.test(posix.basename(path))) out.push(`file name ${posix.basename(path)} is a tool/package configuration file and cannot be edited from the console`);
  if (Buffer.byteLength(content, "utf8") > JSON_LIMITS.bytes) {
    out.push(`JSON file is larger than ${JSON_LIMITS.bytes} bytes`);
    return out;
  }
  let data: unknown;
  try {
    data = JSON.parse(content);
  } catch {
    out.push("content is not valid JSON");
    return out;
  }
  if (typeof data !== "object" || data === null) {
    out.push("top-level JSON value must be an object or an array");
    return out;
  }
  let nodes = 0;
  const seen = new Set<string>();
  const add = (msg: string) => {
    if (!seen.has(msg)) {
      seen.add(msg);
      out.push(msg);
    }
  };
  const walk = (v: unknown, depth: number, where: string) => {
    if (++nodes > JSON_LIMITS.nodes) return add(`JSON has more than ${JSON_LIMITS.nodes} values`);
    if (depth > JSON_LIMITS.depth) return add(`JSON is nested deeper than ${JSON_LIMITS.depth} levels`);
    if (typeof v === "string") {
      if (v.length > JSON_LIMITS.stringChars) add(`string at ${where} is longer than ${JSON_LIMITS.stringChars} characters`);
      if (HTML_IN_DATA.test(v)) add(`string at ${where} contains HTML/script markup, an event handler or a script URL`);
      const n = normaliseUrl(v);
      if (DANGEROUS_SCHEME.test(n) || n.startsWith("//") || n.startsWith("http:")) add(`string at ${where} is a disallowed URL (only https:// and relative links are allowed)`);
      return;
    }
    if (Array.isArray(v)) return v.forEach((x, i) => walk(x, depth + 1, `${where}[${i}]`));
    if (typeof v === "object" && v !== null) {
      for (const [k, x] of Object.entries(v)) {
        if (FORBIDDEN_JSON_KEYS.has(k.toLowerCase())) add(`key "${k.slice(0, 40)}" at ${where} is not allowed (package/tool configuration or prototype key)`);
        walk(x, depth + 1, `${where}.${k.slice(0, 40)}`);
      }
    }
  };
  // JSON.parse turns "__proto__" into an own property, so Object.entries sees it.
  walk(data, 0, "$");
  return out;
}

// ------------------------------------------------------------------ .md
const MD_RULES: readonly Rule[] = [
  { re: /<\s*\/?\s*(script|iframe|frame|frameset|object|embed|applet|portal|form|input|button|textarea|select|base|meta|link|style|svg|math|template|noscript)\b/gi, reason: "raw HTML script/iframe/object/embed/form/style/svg tags are not allowed in Markdown" },
  { re: /<[a-z][^>]*?\s(on[a-z]+|formaction|srcdoc)\s*=/gi, reason: "HTML event handler / formaction / srcdoc attributes are not allowed in Markdown" },
  { re: /\b(javascript|vbscript)\s*(:|&colon;|&#0*58;?|&#x0*3a;?)/gi, reason: "`javascript:`/`vbscript:` URLs are not allowed in Markdown (also not as plain text)" },
];

/** Markdown/HTML link destinations: inline links/images, reference definitions, autolinks, HTML URL attributes. */
const MD_LINK_TARGETS: readonly RegExp[] = [
  /\]\(\s*<?([^)>]*)/g,
  /^[ \t]{0,3}\[[^\]]+\]:\s*<?(\S+)/gm,
  /<([a-z][a-z0-9+.-]*:[^>\s]*)>/gi,
  /\b(?:href|src|srcset|action|formaction|xlink:href|data|poster|background|ping|cite|longdesc|lowsrc|dynsrc)\s*=\s*["']?([^"'>]*)/gi,
];

function checkMarkdown(content: string): string[] {
  const out: string[] = [];
  applyRules(content, MD_RULES, out);
  for (const re of MD_LINK_TARGETS) {
    re.lastIndex = 0;
    let m: RegExpExecArray | null;
    while ((m = re.exec(content))) {
      if (DANGEROUS_SCHEME.test(normaliseUrl(m[1]))) {
        out.push(`line ${lineOf(content, m.index)}: link target uses a javascript:/vbscript:/data:/file:/blob: URL, which is not allowed`);
        return out;
      }
    }
  }
  return out;
}

// ------------------------------------------------------------------ entry point

/**
 * Returns user-facing reasons why the proposed content is refused (empty = passes). Reasons never echo file
 * content beyond import specifiers/key names, and are prefixed with the path. Run at proposal creation, on the
 * proposal detail view, and again before and after the approval is consumed (handlers.ts revalidateFiles).
 */
export function checkContentSafety(path: string, content: string): string[] {
  let reasons: string[];
  switch (contentKind(path)) {
    case "code":
      reasons = checkCode(path, content);
      break;
    case "json":
      reasons = checkJson(path, content);
      break;
    case "markdown":
      reasons = checkMarkdown(content);
      break;
    default:
      reasons = ["file type is not supported by the console (only .tsx, .md and .json)"];
  }
  reasons = [...new Set(reasons)];
  const shown = reasons.slice(0, MAX_REASONS_PER_FILE);
  if (reasons.length > shown.length) shown.push(`${reasons.length - shown.length} more problem(s)`);
  return shown.map((r) => `${path.slice(0, 120)}: content refused: ${r}`);
}
