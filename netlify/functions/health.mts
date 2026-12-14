import type { Config, Context } from "@netlify/functions";
import { errorResponse, json, methodNotAllowed, requestIdOf } from "../lib/http.ts";

// GET /api/health — liveness only. Never returns configuration or secrets.
export default async (req: Request, context: Context): Promise<Response> => {
  try {
    if (req.method !== "GET") return methodNotAllowed("GET");
    return json(200, { ok: true, service: "hotelsync", time: new Date().toISOString() });
  } catch (err) {
    return errorResponse(err, requestIdOf(context));
  }
};

// No `method` filter on purpose: other verbs get a JSON 405 from the handler instead of
// falling through to the SPA rewrite.
export const config: Config = { path: "/api/health" };
