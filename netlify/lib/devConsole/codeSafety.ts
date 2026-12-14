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
// LIMITS (be honest): this is a defence-in-depth layer, NOT a sandbox and NOT a parser. It scans raw text with
// conservative regular expressions (comments and strings included, so false positives are expected and
// accepted). A determined attacker can still obfuscate code past static checks (e.g. assembling property names
// from variables). Mandatory super_admin review of the server-computed diff, the "executable code" warning in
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
  { re: /(?<!(\.|\?\.)\s*)\blocation\b/g, reason: "the global `location` (window.location / location.href) is not allowed" },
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

function checkCode(path: string, content: string): string[] {
  const out: string[] = [];
  applyRules(content, CODE_RULES, out);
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
