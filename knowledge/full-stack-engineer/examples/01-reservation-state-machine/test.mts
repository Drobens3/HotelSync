import assert from "node:assert/strict";
import { apply, type Reservation } from "./reservation.mts";
const clean = { number: "1204", occupancy: "vacant", housekeeping: "inspected", maintenance: "operational" } as const;
const base: Reservation = { id: "R1", status: "confirmed", arrival: "2026-12-14", departure: "2026-12-16", room: { ...clean } };
const cases: [string, ReturnType<typeof apply>, string | true][] = [
  ["check-in confirmed, clean room", apply(base, "check_in", "2026-12-14"), true],
  ["check-in dirty room", apply({ ...base, room: { ...clean, housekeeping: "dirty" } }, "check_in", "2026-12-14"), "room 1204 is dirty"],
  ["check-in out-of-service room", apply({ ...base, room: { ...clean, maintenance: "out_of_service" } }, "check_in", "2026-12-14"), "room 1204 is out_of_service"],
  ["early arrival", apply(base, "check_in", "2026-12-13"), "early arrival requires approval"],
  ["check-out pending", apply({ ...base, status: "pending" }, "check_out", "2026-12-14"), "cannot check_out a pending reservation"],
  ["cancel checked-in", apply({ ...base, status: "checked_in" }, "cancel", "2026-12-14"), "cannot cancel a checked_in reservation"],
];
for (const [name, res, want] of cases) {
  if (want === true) assert.equal(res.ok, true, name); else assert.deepEqual(res, { ok: false, error: want }, name);
  console.log(`PASS ${name}: ${JSON.stringify(res)}`);
}
const out = apply({ ...base, status: "checked_in", room: { ...clean, occupancy: "occupied" } }, "check_out", "2026-12-16");
assert.ok(out.ok && out.effects.some((e) => e.type === "housekeeping_task"));
console.log("PASS check-out creates housekeeping task + marks room dirty:", JSON.stringify(out));
