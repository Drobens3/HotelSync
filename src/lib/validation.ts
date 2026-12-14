/** Pure client-side validation (UX only; the server validates again). */

export interface FieldErrors {
  [field: string]: string | undefined;
}

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

export function validateEmail(email: string): string | null {
  const v = email.trim();
  if (!v) return "Enter your email address.";
  if (v.length > 254 || !EMAIL_RE.test(v)) return "Enter a valid email address.";
  return null;
}

export function validatePassword(password: string): string | null {
  if (password.length < 10) return "Use at least 10 characters.";
  if (password.length > 72) return "Use at most 72 characters.";
  if (!/[a-z]/.test(password)) return "Include a lowercase letter.";
  if (!/[A-Z]/.test(password)) return "Include an uppercase letter.";
  if (!/\d/.test(password)) return "Include a digit.";
  return null;
}

export function validateDisplayName(name: string): string | null {
  const v = name.trim();
  if (v.length < 2) return "Enter at least 2 characters.";
  if (v.length > 80) return "Use at most 80 characters.";
  return null;
}

export function validateSignUp(i: { displayName: string; email: string; password: string }): FieldErrors {
  return compact({
    displayName: validateDisplayName(i.displayName),
    email: validateEmail(i.email),
    password: validatePassword(i.password),
  });
}

export function validateOnboarding(i: {
  orgName: string;
  propertyName: string;
  timezone: string;
  currency: string;
}): FieldErrors {
  const name = (label: string, v: string) => {
    const t = v.trim();
    if (t.length < 2) return `Enter a ${label} (at least 2 characters).`;
    if (t.length > 100) return `The ${label} is too long (max 100 characters).`;
    return null;
  };
  return compact({
    orgName: name("organization name", i.orgName),
    propertyName: name("property name", i.propertyName),
    timezone: i.timezone ? null : "Choose a timezone.",
    currency: /^[A-Z]{3}$/.test(i.currency) ? null : "Choose a currency.",
  });
}

function compact(o: Record<string, string | null>): FieldErrors {
  const out: FieldErrors = {};
  for (const [k, v] of Object.entries(o)) if (v) out[k] = v;
  return out;
}

/**
 * Accept only same-origin relative paths as post-login destinations (prevents open redirects).
 * Auth pages themselves are never valid destinations.
 */
export function safeReturnPath(p: string | null | undefined): string | null {
  if (!p || typeof p !== "string") return null;
  if (!p.startsWith("/") || p.startsWith("//") || p.includes("\\") || /[\u0000-\u001f]/.test(p)) return null;
  if (/^\/(login|signup|reset-password|auth|update-password)(\/|\?|#|$)/.test(p)) return null;
  return p;
}

const MAX_ORGS_RE = /maximum of 3 organizations/i;

/** Map a thrown error to a short, user-safe message. Never exposes stack traces. */
export function friendlyError(err: unknown, fallback = "Something went wrong. Please try again."): string {
  const msg =
    err && typeof err === "object" && "message" in err && typeof (err as { message: unknown }).message === "string"
      ? (err as { message: string }).message
      : "";
  if (!msg) return fallback;
  if (MAX_ORGS_RE.test(msg)) return "You can create at most 3 organizations. Open one of your existing organizations instead.";
  if (/invalid login credentials/i.test(msg)) return "Email or password is incorrect.";
  if (/email not confirmed/i.test(msg)) return "Confirm your email first: open the link we sent you, then sign in.";
  if (/rate limit|too many/i.test(msg)) return "Too many attempts. Please wait a few minutes and try again.";
  if (/failed to fetch|networkerror|load failed/i.test(msg)) return "Cannot reach the server. Check your connection and try again.";
  if (/invalid timezone/i.test(msg)) return "That time zone is not valid. Please choose one from the list.";
  if (/password/i.test(msg)) return "That password is not accepted. Use at least 8 characters, with letters and numbers.";
  if (/already registered|already been registered/i.test(msg)) return "An account with this email already exists. Try signing in.";
  return fallback;
}

const CALLBACK_GENERIC = "Sign-in failed. Please try again.";

/**
 * Map an OAuth/email-link error code from the callback URL to fixed text.
 * URL text (error_description) is attacker-controllable and is never rendered.
 */
export function authCallbackMessage(code: string | null | undefined): string {
  switch ((code ?? "").toLowerCase()) {
    case "access_denied":
      return "Sign-in was cancelled or the link is no longer valid. Please try again.";
    case "otp_expired":
      return "This link has expired. Please request a new one.";
    case "server_error":
    case "temporarily_unavailable":
      return "Sign-in is temporarily unavailable. Please try again in a few minutes.";
    default:
      return CALLBACK_GENERIC;
  }
}
