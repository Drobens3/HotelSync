/**
 * Browser API client. All calls go to same-origin /api/v1 (proxied to FastAPI),
 * so httpOnly auth cookies are sent automatically. State-changing requests echo
 * the readable `hs_csrf` cookie in X-CSRF-Token (double-submit protection).
 */

export class ApiError extends Error {
  status: number;
  detail: unknown;
  headers: Headers;
  constructor(status: number, message: string, detail: unknown, headers: Headers) {
    super(message);
    this.status = status;
    this.detail = detail;
    this.headers = headers;
  }
}

const PROPERTY_KEY = "hs_property";

export function getStoredPropertyId(): string | null {
  if (typeof window === "undefined") return null;
  return window.localStorage.getItem(PROPERTY_KEY);
}

export function setStoredPropertyId(id: string) {
  window.localStorage.setItem(PROPERTY_KEY, id);
}

function readCookie(name: string): string | null {
  if (typeof document === "undefined") return null;
  const match = document.cookie.split("; ").find((c) => c.startsWith(`${name}=`));
  return match ? decodeURIComponent(match.split("=").slice(1).join("=")) : null;
}

function messageFrom(body: unknown, status: number): string {
  if (body && typeof body === "object" && "detail" in body) {
    const detail = (body as { detail: unknown }).detail;
    if (typeof detail === "string") return detail;
    if (Array.isArray(detail) && detail.length) {
      const first = detail[0] as { msg?: string; loc?: unknown[] };
      const field = Array.isArray(first.loc) ? String(first.loc[first.loc.length - 1]) : "";
      return `${field ? `${field}: ` : ""}${(first.msg ?? "Invalid input").replace(/^Value error, /, "")}`;
    }
  }
  if (status === 429) return "Too many requests. Please wait a moment.";
  if (status >= 500) return "The server had a problem. Please try again.";
  return `Request failed (${status})`;
}

let refreshing: Promise<boolean> | null = null;

async function refreshSession(): Promise<boolean> {
  if (!refreshing) {
    refreshing = fetch("/api/v1/auth/refresh", { method: "POST", credentials: "same-origin" })
      .then((r) => r.ok)
      .catch(() => false)
      .finally(() => {
        setTimeout(() => (refreshing = null), 0);
      });
  }
  return refreshing;
}

export interface RequestOptions {
  method?: "GET" | "POST" | "PATCH" | "PUT" | "DELETE";
  body?: unknown;
  property?: boolean | string;
  retry?: boolean;
}

export async function api<T = unknown>(path: string, opts: RequestOptions = {}): Promise<T> {
  const method = opts.method ?? "GET";
  const headers: Record<string, string> = { Accept: "application/json" };
  if (opts.body !== undefined) headers["Content-Type"] = "application/json";
  if (method !== "GET") {
    const csrf = readCookie("hs_csrf");
    if (csrf) headers["X-CSRF-Token"] = csrf;
  }
  if (opts.property) {
    const pid = typeof opts.property === "string" ? opts.property : getStoredPropertyId();
    if (pid) headers["X-Property-Id"] = pid;
  }
  const res = await fetch(`/api/v1${path}`, {
    method,
    headers,
    credentials: "same-origin",
    body: opts.body !== undefined ? JSON.stringify(opts.body) : undefined,
  });
  if (res.status === 401 && opts.retry !== false && !path.startsWith("/auth/login") && !path.startsWith("/auth/refresh")) {
    if (await refreshSession()) return api<T>(path, { ...opts, retry: false });
  }
  if (res.status === 204) return undefined as T;
  const text = await res.text();
  const body = text ? safeJson(text) : null;
  if (!res.ok) throw new ApiError(res.status, messageFrom(body, res.status), body, res.headers);
  return body as T;
}

function safeJson(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    return text;
  }
}

/** SWR fetcher for property-scoped endpoints: key is [path, propertyId]. */
export const propertyFetcher = ([path, propertyId]: [string, string]) => api(path, { property: propertyId });
export const fetcher = (path: string) => api(path);
