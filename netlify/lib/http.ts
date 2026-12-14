// Shared HTTP helpers for Netlify Functions (ARCHITECTURE.md section 6).
// Error shape: { error: { code, message } }. Private responses are never cached.

export class HttpError extends Error {
  readonly status: number;
  readonly code: string;
  constructor(status: number, code: string, message: string) {
    super(message);
    this.name = "HttpError";
    this.status = status;
    this.code = code;
  }
}

export function json(status: number, body: unknown, extraHeaders: Record<string, string> = {}): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      "content-type": "application/json; charset=utf-8",
      "cache-control": "no-store",
      "x-content-type-options": "nosniff",
      ...extraHeaders,
    },
  });
}

/** Request id: Netlify's `context.requestId` when present, else a random UUID. */
export function requestIdOf(context?: { requestId?: string }): string {
  return context?.requestId || crypto.randomUUID();
}

/**
 * Maps any thrown value to a JSON response. HttpError is passed through (its message is
 * written by us and safe to show). Anything else becomes a generic 500: details are logged
 * server-side with the request id and never returned to the client.
 */
export function errorResponse(err: unknown, requestId: string): Response {
  if (err instanceof HttpError) {
    return json(err.status, { error: { code: err.code, message: err.message } });
  }
  // Log only the error name/message, not request headers or tokens.
  const name = err instanceof Error ? err.name : typeof err;
  const message = err instanceof Error ? err.message : "non-error thrown";
  console.error(`[${requestId}] unhandled error: ${name}: ${message}`);
  return json(500, { error: { code: "internal_error", message: "Internal error" } });
}

export function methodNotAllowed(allowed: string): Response {
  return json(
    405,
    { error: { code: "method_not_allowed", message: `Use ${allowed}` } },
    { allow: allowed },
  );
}
