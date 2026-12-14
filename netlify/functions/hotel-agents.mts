import type { Config, Context } from "@netlify/functions";
import { handleList, wrap } from "../lib/hotelAgents/handlers.ts";

// GET /api/hotel-agents?organization_id=<uuid> — the hotel operations agents the caller's role may use (Team B).
const handler = wrap(handleList);
export default (req: Request, context: Context) => handler(req, context);

export const config: Config = { path: "/api/hotel-agents" };
