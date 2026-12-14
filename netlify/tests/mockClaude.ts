// MOCK of the Anthropic Messages API for tests. NOT the real service: replies are scripted by the test.
// Used by the hotel agent unit tests and the live integration script; it never sees a real API key.
import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";

export interface MockRequest {
  headers: Record<string, string | string[] | undefined>;
  body: {
    model: string;
    max_tokens: number;
    system: { type: string; text: string; cache_control?: unknown }[];
    messages: { role: string; content: unknown }[];
    tools?: Record<string, unknown>[];
    tool_choice?: unknown;
  };
}
export type MockReply = { status?: number; body: unknown } | ((req: MockRequest) => { status?: number; body: unknown });

export const textReply = (text: string, usage = { input_tokens: 1000, output_tokens: 100 }) => ({
  body: { id: "msg_mock", type: "message", role: "assistant", model: "mock", content: [{ type: "text", text }], stop_reason: "end_turn", usage },
});
export const toolReply = (name: string, input: unknown, id = `toolu_mock_${Math.random().toString(16).slice(2, 8)}`, usage = { input_tokens: 1000, output_tokens: 100 }) => ({
  body: { id: "msg_mock", type: "message", role: "assistant", model: "mock", content: [{ type: "tool_use", id, name, input }], stop_reason: "tool_use", usage },
});

export async function startMockClaude(): Promise<{ url: string; requests: MockRequest[]; queue: MockReply[]; close(): Promise<void> }> {
  const requests: MockRequest[] = [];
  const queue: MockReply[] = [];
  const server: Server = createServer((req, res) => {
    let raw = "";
    req.on("data", (c) => (raw += c));
    req.on("end", () => {
      const rec: MockRequest = { headers: req.headers, body: JSON.parse(raw || "{}") };
      requests.push(rec);
      const next = queue.shift();
      const out = typeof next === "function" ? next(rec) : next;
      if (!out) {
        res.writeHead(500, { "content-type": "application/json" }).end(JSON.stringify({ type: "error", error: { type: "api_error", message: "mock queue empty" } }));
        return;
      }
      res.writeHead(out.status ?? 200, { "content-type": "application/json" }).end(JSON.stringify(out.body));
    });
  });
  await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));
  const { port } = server.address() as AddressInfo;
  return { url: `http://127.0.0.1:${port}`, requests, queue, close: () => new Promise((r) => server.close(() => r())) };
}
