// Build-time CSP pin for the Supabase project origin (Vera F3 / C3).
//
// netlify.toml cannot template environment variables, so its header policy keeps the outer bound
// `connect-src 'self' https://*.supabase.co`. This plugin injects a second policy as a <meta> tag
// that pins connect-src to the exact project origin from VITE_SUPABASE_URL. Browsers enforce every
// policy delivered with a page and a request must pass all of them, so the meta policy narrows the
// header policy: https://developer.mozilla.org/en-US/docs/Web/HTTP/Guides/CSP ("Multiple policies"),
// W3C CSP3 section 8.1 (https://www.w3.org/TR/CSP3/#multiple-policies).
// Only connect-src is used in the meta policy: frame-ancestors, report-uri and sandbox are ignored
// in <meta> (MDN), and those stay in the header.
import type { Plugin } from "vite";

const SUPABASE_CLOUD = /^https:\/\/[a-z0-9]{10,40}\.supabase\.co$/;
const LOOPBACK = /^http:\/\/(localhost|127\.0\.0\.1|\[::1\])(:\d{1,5})?$/;

/** Returns the validated origin, or throws. Only the origin is kept (path, query, credentials dropped). */
export function supabaseOrigin(value: string): string {
  let origin: string;
  try {
    origin = new URL(value).origin;
  } catch {
    throw new Error("VITE_SUPABASE_URL is not a valid URL");
  }
  if (!SUPABASE_CLOUD.test(origin) && !LOOPBACK.test(origin)) {
    throw new Error("VITE_SUPABASE_URL must be https://<project-ref>.supabase.co (or a loopback http origin for local development)");
  }
  return origin;
}

export function supabaseCspContent(origin: string): string {
  return `connect-src 'self' ${origin}`;
}

export function supabaseCspPlugin(): Plugin {
  let url: string | undefined;
  return {
    name: "hotelsync-supabase-csp",
    apply: "build", // dev server needs the Vite HMR websocket; production builds only
    configResolved(config) {
      url = (config.env.VITE_SUPABASE_URL as string | undefined)?.trim() || undefined;
    },
    transformIndexHtml() {
      if (!url) {
        console.warn("\n[hotelsync-supabase-csp] WARNING: VITE_SUPABASE_URL is not set; no Supabase CSP pin injected (header wildcard from netlify.toml applies). Set it before a deploy build.\n");
        return [];
      }
      const origin = supabaseOrigin(url); // throws -> build fails on malformed values
      return [{ tag: "meta", attrs: { "http-equiv": "Content-Security-Policy", content: supabaseCspContent(origin) }, injectTo: "head-prepend" }];
    },
  };
}
