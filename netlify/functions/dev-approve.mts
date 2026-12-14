import type { Config } from "@netlify/functions";
import { handleApprove, wrap } from "../lib/devConsole/handlers.ts";

// POST /api/dev-agents/proposals/:id/approve {sha256} — atomic single-use approval, then exactly one
// fast-forward commit through the GitHub Git Data API (force:false). Security-critical: Vera reviews changes.
export default wrap(handleApprove);

export const config: Config = { path: "/api/dev-agents/proposals/:id/approve" };
