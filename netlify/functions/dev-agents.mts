import type { Config } from "@netlify/functions";
import { handleAgents, wrap } from "../lib/devConsole/handlers.ts";

// GET /api/dev-agents — development agent registry (no prompts) + console configuration state. super_admin only.
export default wrap(handleAgents);

export const config: Config = { path: "/api/dev-agents" };
