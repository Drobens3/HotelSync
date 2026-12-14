import { env } from "./env";

/** Direct HTTP to the REAL local GoTrue / PostgREST with a publishable key (what any browser client could do). */
export async function passwordLogin(email: string, password: string): Promise<{ token: string; userId: string }> {
  const res = await fetch(`${env.supabaseUrl}/auth/v1/token?grant_type=password`, {
    method: "POST",
    headers: { apikey: env.publishableKey, "Content-Type": "application/json" },
    body: JSON.stringify({ email, password }),
  });
  if (!res.ok) throw new Error(`password login failed: HTTP ${res.status}`);
  const j = (await res.json()) as { access_token: string; user: { id: string } };
  return { token: j.access_token, userId: j.user.id };
}

export async function rest(token: string, method: string, path: string, body?: unknown, extra: Record<string, string> = {}) {
  const res = await fetch(`${env.supabaseUrl}/rest/v1/${path}`, {
    method,
    headers: {
      apikey: env.publishableKey,
      Authorization: `Bearer ${token}`,
      "Content-Type": "application/json",
      ...extra,
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const text = await res.text();
  let json: unknown = null;
  try { json = text ? JSON.parse(text) : null; } catch { /* non-JSON body */ }
  return { status: res.status, json, text };
}
