import { env } from "./env";

interface Summary { ID: string; Subject: string; To: { Address: string }[]; Created: string }

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** Polls Mailpit until a message addressed to `to` (optionally matching subject) arrives. REAL local Mailpit. */
export async function waitForEmail(to: string, opts: { subject?: RegExp; timeoutMs?: number; afterIds?: Set<string> } = {}) {
  const deadline = Date.now() + (opts.timeoutMs ?? 20_000);
  let last = "";
  while (Date.now() < deadline) {
    const res = await fetch(`${env.mailpitUrl}/api/v1/search?query=${encodeURIComponent(`to:${to}`)}`);
    if (res.ok) {
      const body = (await res.json()) as { messages: Summary[] };
      const hit = body.messages.find((m) => (!opts.subject || opts.subject.test(m.Subject)) && !opts.afterIds?.has(m.ID));
      if (hit) {
        const full = await fetch(`${env.mailpitUrl}/api/v1/message/${hit.ID}`);
        const msg = (await full.json()) as { ID: string; Subject: string; HTML: string; Text: string };
        return msg;
      }
      last = `${body.messages.length} message(s) for ${to}, none matching`;
    } else last = `mailpit HTTP ${res.status}`;
    await sleep(500);
  }
  throw new Error(`No email for ${to} within timeout (${last})`);
}

/** Extracts the first Supabase verify link (…/auth/v1/verify?token=…&type=…&redirect_to=…) from a message. */
export function extractVerifyLink(msg: { HTML: string; Text: string }): string {
  const src = `${msg.HTML}\n${msg.Text}`;
  const m = /https?:\/\/[^\s"'<>]+\/auth\/v1\/verify\?[^\s"'<>]+/.exec(src);
  if (!m) throw new Error("No verify link found in email");
  return m[0].replace(/&amp;/g, "&");
}

export async function messageIdsFor(to: string): Promise<Set<string>> {
  const res = await fetch(`${env.mailpitUrl}/api/v1/search?query=${encodeURIComponent(`to:${to}`)}`);
  const body = (await res.json()) as { messages: Summary[] };
  return new Set(body.messages.map((m) => m.ID));
}
