// requireUser: verifies the caller's Supabase access token and returns a client that acts
// AS THE USER (publishable key + the user's Authorization header), so RLS always applies.
import { createClient, type JwtPayload, type SupabaseClient } from "@supabase/supabase-js";
import { getSupabaseEnv } from "./env.ts";
import { HttpError } from "./http.ts";

export interface AuthedUser {
  userId: string;
  email: string | null;
  token: string;
  supabase: SupabaseClient;
}

const unauthorized = () => new HttpError(401, "unauthorized", "Sign in required");

export function extractBearer(req: Request): string {
  const header = req.headers.get("authorization");
  const match = header ? /^Bearer\s+([A-Za-z0-9._~+/=-]+)$/i.exec(header.trim()) : null;
  if (!match || match[1].length > 4096) throw unauthorized();
  return match[1];
}

export async function requireUser(req: Request): Promise<AuthedUser> {
  const token = extractBearer(req);
  const { url, publishableKey } = getSupabaseEnv();
  const supabase = createClient(url, publishableKey, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
    global: { headers: { Authorization: `Bearer ${token}` } },
  });

  // getClaims verifies the signature against the project's JWKS (or asks the Auth server for
  // projects without asymmetric keys) and checks exp. Never use getSession() server-side.
  // getClaims can THROW (not just return error) on a malformed/tampered token, e.g. a payload
  // that no longer decodes as JSON (found by the live test). Any failure here is a 401.
  let claims: JwtPayload | undefined;
  try {
    const { data, error } = await supabase.auth.getClaims(token);
    if (!error) claims = data?.claims;
  } catch {
    claims = undefined;
  }
  if (!claims) throw unauthorized();
  const { sub, role, email } = claims;
  // The publishable/anon key is itself a JWT with role "anon" and no user: reject it.
  if (!sub || role !== "authenticated") throw unauthorized();

  return { userId: sub, email: typeof email === "string" ? email : null, token, supabase };
}
