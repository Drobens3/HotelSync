import type { Config, Context } from "@netlify/functions";
import { requireUser } from "../lib/auth.ts";
import { errorResponse, HttpError, json, methodNotAllowed, requestIdOf } from "../lib/http.ts";

// GET /api/me — caller's profile + memberships, read AS THE USER (RLS applies).
export default async (req: Request, context: Context): Promise<Response> => {
  const requestId = requestIdOf(context);
  try {
    if (req.method !== "GET") return methodNotAllowed("GET");
    const { userId, email, supabase } = await requireUser(req);

    const [profileRes, membersRes] = await Promise.all([
      supabase.from("profiles").select("id, display_name, platform_role").eq("id", userId).maybeSingle(),
      supabase.from("organization_members").select("organization_id, role, organizations(id, name)").eq("user_id", userId),
    ]);
    if (profileRes.error || membersRes.error) {
      console.error(`[${requestId}] me query failed: ${profileRes.error?.code ?? ""} ${membersRes.error?.code ?? ""}`);
      throw new HttpError(500, "internal_error", "Internal error");
    }
    // Authorization comes from the DB row, never from JWT user_metadata.
    const platformRole = profileRes.data?.platform_role ?? "user";

    type Row = { organization_id: string; role: string; organizations: { id: string; name: string } | { id: string; name: string }[] | null };
    const memberships = ((membersRes.data ?? []) as Row[]).map((m) => {
      const org = Array.isArray(m.organizations) ? m.organizations[0] : m.organizations;
      return { organization_id: m.organization_id, organization_name: org?.name ?? null, role: m.role };
    });

    return json(200, { user: { id: userId, email }, platform_role: platformRole, memberships });
  } catch (err) {
    return errorResponse(err, requestId);
  }
};

export const config: Config = { path: "/api/me" };
