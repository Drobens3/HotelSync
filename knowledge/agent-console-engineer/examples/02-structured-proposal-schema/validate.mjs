// Server-side validation of a model's propose_code_change tool input (never trust the model).
import assert from "node:assert/strict";
import fs from "node:fs";
const tool = JSON.parse(fs.readFileSync(new URL("./propose_code_change.tool.json", import.meta.url)));
const LIMITS = { summary: 120, files: 5, fileBytes: 100_000 };

export function validateProposal(input) {
  const errs = [];
  const s = tool.input_schema;
  if (typeof input !== "object" || input === null) return ["input must be an object"];
  for (const k of s.required) if (!(k in input)) errs.push(`missing ${k}`);
  for (const k of Object.keys(input)) if (!(k in s.properties)) errs.push(`unexpected field ${k}`);
  if (typeof input.summary === "string" && input.summary.length > LIMITS.summary) errs.push("summary too long");
  if (!Array.isArray(input.files) || input.files.length === 0) errs.push("files must be a non-empty array");
  else {
    if (input.files.length > LIMITS.files) errs.push("too many files");
    const seen = new Set();
    input.files.forEach((f, i) => {
      for (const k of ["path", "action", "content"]) if (typeof f?.[k] !== "string") errs.push(`files[${i}].${k} must be a string`);
      if (f && !["create", "update"].includes(f.action)) errs.push(`files[${i}].action invalid`);
      if (f && Buffer.byteLength(f.content ?? "") > LIMITS.fileBytes) errs.push(`files[${i}] too large`);
      if (f && seen.has(f.path)) errs.push(`duplicate path ${f.path}`); seen.add(f?.path);
    });
  }
  return errs;
}

const good = { summary: "Show 3-day forecast in weather widget", rationale: "Owner asked for next three days.", files: [{ path: "src/components/weather/WeatherCard.tsx", action: "update", content: "export const FORECAST_DAYS = 3;\n" }] };
const bad = [
  [{ ...good, files: [] }, "files must be a non-empty array"],
  [{ ...good, commit: true }, "unexpected field commit"],
  [{ ...good, files: [{ ...good.files[0], action: "delete" }] }, "files[0].action invalid"],
  [{ ...good, files: [good.files[0], good.files[0]] }, "duplicate path src/components/weather/WeatherCard.tsx"],
  [{ summary: "x" }, "missing rationale"],
];
assert.deepEqual(validateProposal(good), []); console.log("PASS valid proposal accepted");
for (const [input, msg] of bad) { const e = validateProposal(input); assert.ok(e.includes(msg), JSON.stringify(e)); console.log(`PASS rejected: ${msg}`); }
console.log("tool definition sent to the Messages API:", JSON.stringify({ name: tool.name, strict: tool.strict, required: tool.input_schema.required }));
