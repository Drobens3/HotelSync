import type { Config, Context } from "@netlify/functions";
import { handleChat, wrap } from "../lib/hotelAgents/handlers.ts";

// POST /api/hotel-agents/chat — one user message to one hotel agent. Read tools run as the user; write tools only
// create pending proposals. Synchronous (60 s limit): each Claude call aborts after 50 s, at most 6 calls per message.
const handler = wrap(handleChat);
export default (req: Request, context: Context) => handler(req, context);

export const config: Config = { path: "/api/hotel-agents/chat" };
