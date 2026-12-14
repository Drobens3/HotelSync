// propose_code_change: strict tool definition (from knowledge/agent-console-engineer/examples/
// 02-structured-proposal-schema) plus server-side re-validation, canonical serialisation and hashing.
// The model's output is never trusted: every field is re-checked here, paths against the allow-list,
// content against the secret patterns and the content security rules (codeSafety.ts, Vera M5).
import { createHash } from "node:crypto";
import { validatePath } from "../allowlist.ts";
import { findSecrets } from "./secrets.ts";
import { checkContentSafety } from "./codeSafety.ts";

export const PROPOSE_TOOL = {
  name: "propose_code_change",
  description:
    "Propose a change to HotelSync files. The server validates every path against the allow-list, computes the diff itself and stores the proposal for human approval. Proposing does NOT commit anything.",
  strict: true,
  input_schema: {
    type: "object",
    additionalProperties: false,
    required: ["summary", "rationale", "files"],
    properties: {
      summary: { type: "string", description: "One-line description of the change (max 120 chars)." },
      rationale: { type: "string", description: "Why this change satisfies the request." },
      files: {
        type: "array",
        description: "Full new contents for each changed file (max 5 files).",
        items: {
          type: "object",
          additionalProperties: false,
          required: ["path", "action", "content"],
          properties: {
            path: { type: "string", description: "Repository-relative POSIX path." },
            action: { type: "string", enum: ["create", "update"] },
            content: { type: "string", description: "Complete file content after the change." },
          },
        },
      },
    },
  },
} as const;

export const LIMITS = { summary: 120, rationale: 4000, files: 5, fileBytes: 100_000, totalBytes: 300_000 } as const;

export interface ProposedFile {
  path: string;
  action: "create" | "update";
  content: string;
}
export interface ProposalInput {
  summary: string;
  rationale: string;
  files: ProposedFile[];
}

/** Returns a list of human-readable problems; empty means valid. Never echoes file content. */
export function validateProposalInput(input: unknown): string[] {
  const errs: string[] = [];
  if (typeof input !== "object" || input === null || Array.isArray(input)) return ["input must be an object"];
  const o = input as Record<string, unknown>;
  const props = PROPOSE_TOOL.input_schema.properties;
  for (const k of PROPOSE_TOOL.input_schema.required) if (!(k in o)) errs.push(`missing ${k}`);
  for (const k of Object.keys(o)) if (!(k in props)) errs.push(`unexpected field ${k.slice(0, 40)}`);
  if (typeof o.summary !== "string" || o.summary.trim() === "") errs.push("summary must be a non-empty string");
  else if (o.summary.length > LIMITS.summary) errs.push("summary too long");
  if (typeof o.rationale !== "string" || o.rationale.trim() === "") errs.push("rationale must be a non-empty string");
  else if (o.rationale.length > LIMITS.rationale) errs.push("rationale too long");
  if (!Array.isArray(o.files) || o.files.length === 0) {
    errs.push("files must be a non-empty array");
    return errs;
  }
  if (o.files.length > LIMITS.files) errs.push("too many files");
  const seen = new Set<string>();
  let total = 0;
  o.files.forEach((f: unknown, i: number) => {
    if (typeof f !== "object" || f === null) {
      errs.push(`files[${i}] must be an object`);
      return;
    }
    const file = f as Record<string, unknown>;
    for (const k of Object.keys(file)) if (!["path", "action", "content"].includes(k)) errs.push(`files[${i}] unexpected field ${k.slice(0, 40)}`);
    for (const k of ["path", "action", "content"]) if (typeof file[k] !== "string") errs.push(`files[${i}].${k} must be a string`);
    if (file.action !== "create" && file.action !== "update") errs.push(`files[${i}].action invalid`);
    if (typeof file.path === "string") {
      const v = validatePath(file.path);
      if (v !== "ok") errs.push(`files[${i}].path rejected (${v}): ${JSON.stringify(file.path.slice(0, 120))}`);
      if (seen.has(file.path)) errs.push(`duplicate path ${file.path.slice(0, 120)}`);
      seen.add(file.path);
    }
    if (typeof file.content === "string") {
      const bytes = Buffer.byteLength(file.content, "utf8");
      total += bytes;
      if (bytes > LIMITS.fileBytes) errs.push(`files[${i}] too large`);
      if (file.content.includes("\0")) errs.push(`files[${i}] contains a NUL byte`);
      const secrets = findSecrets(file.content);
      if (secrets.length) errs.push(`files[${i}] contains secret-like content (${secrets.join(", ")})`);
      // Content rules only when the path itself is acceptable (a refused path is already a hard failure).
      if (typeof file.path === "string" && validatePath(file.path) === "ok") errs.push(...checkContentSafety(file.path, file.content));
    }
  });
  if (total > LIMITS.totalBytes) errs.push("proposal too large");
  return errs;
}

export interface CanonicalFile extends ProposedFile {
  /** Git blob SHA of the file at base_commit_sha, or null when the file does not exist there. */
  base_sha: string | null;
}
export interface CanonicalProposal {
  agent_id: string;
  base_commit_sha: string | null;
  files: CanonicalFile[];
  summary: string;
  title: string;
}

/** Deterministic JSON: object keys sorted recursively, no whitespace. */
export function canonicalJson(value: unknown): string {
  if (value === null || typeof value !== "object") return JSON.stringify(value);
  if (Array.isArray(value)) return `[${value.map(canonicalJson).join(",")}]`;
  const o = value as Record<string, unknown>;
  return `{${Object.keys(o)
    .filter((k) => o[k] !== undefined)
    .sort()
    .map((k) => `${JSON.stringify(k)}:${canonicalJson(o[k])}`)
    .join(",")}}`;
}

export function buildCanonical(p: CanonicalProposal): string {
  const files = [...p.files]
    .sort((a, b) => (a.path < b.path ? -1 : a.path > b.path ? 1 : 0))
    .map((f) => ({ action: f.action, base_sha: f.base_sha, content: f.content, path: f.path }));
  return canonicalJson({ agent_id: p.agent_id, base_commit_sha: p.base_commit_sha, files, summary: p.summary, title: p.title });
}

export const sha256Hex = (s: string): string => createHash("sha256").update(s, "utf8").digest("hex");

/** Parses a stored canonical payload and proves it is canonical (re-serialises to the same bytes). */
export function parseCanonical(text: string): CanonicalProposal {
  const parsed = JSON.parse(text) as CanonicalProposal;
  if (buildCanonical(parsed) !== text) throw new Error("payload is not canonical");
  return parsed;
}
