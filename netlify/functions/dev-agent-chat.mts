import type { Config } from "@netlify/functions";
import { handleChat, wrap } from "../lib/devConsole/handlers.ts";

// POST /api/dev-agents/chat — one Claude call for one development agent; may store a PENDING proposal.
// Synchronous (60 s limit): max_tokens 2000 and a 50 s abort. Upgrade path: docs/AGENT_CONSOLE.md.
export default wrap(handleChat);

export const config: Config = { path: "/api/dev-agents/chat" };
