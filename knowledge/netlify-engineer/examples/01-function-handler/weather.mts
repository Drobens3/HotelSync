// Netlify Function (modern syntax) — docs/research/netlify.md.
// In the real project: import type { Config, Context } from "@netlify/functions";
type Context = { ip?: string };
type Config = { path: string; method?: string[] };

export default async (req: Request, _context: Context): Promise<Response> => {
  const url = new URL(req.url);
  const auth = req.headers.get("authorization");
  if (!auth?.startsWith("Bearer ")) return json(401, { error: { code: "unauthenticated", message: "Sign in required" } });
  const propertyId = url.searchParams.get("propertyId");
  if (!propertyId || !/^[0-9a-f-]{36}$/.test(propertyId)) return json(400, { error: { code: "invalid_property", message: "propertyId must be a UUID" } });
  // Real implementation: verify token with Supabase, check membership, load lat/lon/timezone, call weather service.
  return json(200, { propertyId, note: "token verification + weather lookup happen here" });
};
export const config: Config = { path: "/api/weather", method: ["GET"] };
const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json", "cache-control": "no-store" } });
