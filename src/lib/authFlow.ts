import { safeReturnPath } from "./validation";

/*
 * PKCE flow notes
 * ---------------
 * Supabase only redirects to URLs on its exact-match allow-list (supabase/config.jsonc), so every
 * email link and OAuth flow returns to exactly `${origin}/auth/callback` with NO extra query string.
 * To remember where to go afterwards we keep a tiny "intent" in localStorage (same browser is
 * required anyway: PKCE stores the code verifier in this browser's storage).
 *   - signUp confirmation:  emailRedirectTo = /auth/callback  -> ?code=...  -> exchangeCodeForSession
 *   - Google:               redirectTo      = /auth/callback  -> ?code=...  -> exchangeCodeForSession
 *   - password reset:       redirectTo      = /auth/callback, intent "recovery" -> after the exchange
 *                           the user has a session and is sent to /update-password (updateUser).
 */
const RETURN_KEY = "hs.returnTo";
const INTENT_KEY = "hs.authIntent";

export const callbackUrl = () => `${window.location.origin}/auth/callback`;

export function rememberReturnTo(path: string | null | undefined) {
  const safe = safeReturnPath(path);
  if (safe) localStorage.setItem(RETURN_KEY, safe);
  else localStorage.removeItem(RETURN_KEY);
}

export function rememberRecoveryIntent() {
  localStorage.setItem(INTENT_KEY, "recovery");
}

/** Read and clear the post-callback destination. */
export function takePostAuthPath(): string {
  const intent = localStorage.getItem(INTENT_KEY);
  const ret = safeReturnPath(localStorage.getItem(RETURN_KEY));
  localStorage.removeItem(INTENT_KEY);
  localStorage.removeItem(RETURN_KEY);
  if (intent === "recovery") return "/update-password";
  return ret ?? "/dashboard";
}
