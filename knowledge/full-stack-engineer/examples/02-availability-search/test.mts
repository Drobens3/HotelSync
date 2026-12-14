import assert from "node:assert/strict";
import { availableRooms } from "./availability.mts";
const rooms = [
  { id: "a", number: "101", type: "STK", maintenance: "operational" },
  { id: "b", number: "102", type: "STK", maintenance: "operational" },
  { id: "c", number: "201", type: "DLK", maintenance: "out_of_service" },
];
const stays = [
  { roomId: "a", arrival: "2026-12-10", departure: "2026-12-12", status: "confirmed" },
  { roomId: "b", arrival: "2026-12-11", departure: "2026-12-13", status: "cancelled" },
];
const n = (r: { number: string }[]) => r.map((x) => x.number);
assert.deepEqual(n(availableRooms(rooms, stays, "2026-12-11", "2026-12-12")), ["102"]); console.log("PASS overlap excludes 101; cancelled stay does not block 102; out-of-service 201 excluded");
assert.deepEqual(n(availableRooms(rooms, stays, "2026-12-12", "2026-12-14")), ["101", "102"]); console.log("PASS back-to-back stay allowed (departure day = next arrival)");
assert.deepEqual(n(availableRooms(rooms, stays, "2026-12-12", "2026-12-14", "DLK")), []); console.log("PASS type filter");
assert.throws(() => availableRooms(rooms, stays, "2026-12-14", "2026-12-14")); console.log("PASS zero-night search rejected");
console.log("NOTE: the database exclusion constraint remains the final guard against races (see database-engineer example 01).");
