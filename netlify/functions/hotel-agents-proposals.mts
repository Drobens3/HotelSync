import type { Config, Context } from "@netlify/functions";
import { handleProposalAction, handleProposalList, wrap } from "../lib/hotelAgents/handlers.ts";
import { HttpError } from "../lib/http.ts";

// GET  /api/hotel-agents/proposals?organization_id=<uuid>   recent proposals visible to the caller (RLS)
// POST /api/hotel-agents/proposals/:id/approve  {sha256}   atomic single-use approval, then execution as the approver
// POST /api/hotel-agents/proposals/:id/reject
const list = wrap(handleProposalList);
export default (req: Request, context: Context) => {
  const m = /^\/api\/hotel-agents\/proposals\/([^/]+)\/([a-z]+)\/?$/.exec(new URL(req.url).pathname);
  if (!m) return list(req, context);
  return wrap(async (r, requestId) => {
    if (!m) throw new HttpError(404, "not_found", "Not found");
    return handleProposalAction(r, requestId, m[1], m[2]);
  })(req, context);
};

export const config: Config = { path: ["/api/hotel-agents/proposals", "/api/hotel-agents/proposals/:id/:action"] };
