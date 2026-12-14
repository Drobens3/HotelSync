import type { Config } from "@netlify/functions";
import { handleProposals, wrap } from "../lib/devConsole/handlers.ts";

// GET  /api/dev-agents/proposals              recent proposals
// GET  /api/dev-agents/proposals/:id          proposal + server-computed unified diff
// POST /api/dev-agents/proposals/:id/reject   final rejection
// GET  /api/dev-agents/proposals/:id/deploy   verified deploy state (Netlify API) or "unverified"
export default wrap(handleProposals);

export const config: Config = {
  path: [
    "/api/dev-agents/proposals",
    "/api/dev-agents/proposals/:id",
    "/api/dev-agents/proposals/:id/reject",
    "/api/dev-agents/proposals/:id/deploy",
  ],
};
