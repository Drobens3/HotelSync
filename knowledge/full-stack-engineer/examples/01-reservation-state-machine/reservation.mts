// Reservation lifecycle used by BOTH the UI endpoints and hotel operations agents.
export type Status = "pending" | "confirmed" | "checked_in" | "checked_out" | "cancelled" | "no_show";
export type Action = "confirm" | "check_in" | "check_out" | "cancel" | "mark_no_show";

const TRANSITIONS: Record<Action, { from: Status[]; to: Status }> = {
  confirm: { from: ["pending"], to: "confirmed" },
  check_in: { from: ["confirmed"], to: "checked_in" },
  check_out: { from: ["checked_in"], to: "checked_out" },
  cancel: { from: ["pending", "confirmed"], to: "cancelled" },
  mark_no_show: { from: ["confirmed"], to: "no_show" },
};

export interface Room { number: string; occupancy: "vacant" | "occupied"; housekeeping: "clean" | "dirty" | "cleaning_in_progress" | "inspected" | "do_not_disturb"; maintenance: "operational" | "maintenance_required" | "out_of_service" }
export interface Reservation { id: string; status: Status; arrival: string; departure: string; room?: Room }
export type Effect = { type: "room_update"; room: string; patch: Partial<Room> } | { type: "housekeeping_task"; room: string; priority: "normal" | "high" } | { type: "history"; from: Status; to: Status };

export function apply(r: Reservation, action: Action, businessDate: string): { ok: true; status: Status; effects: Effect[] } | { ok: false; error: string } {
  const t = TRANSITIONS[action];
  if (!t.from.includes(r.status)) return { ok: false, error: `cannot ${action} a ${r.status} reservation` };
  const effects: Effect[] = [{ type: "history", from: r.status, to: t.to }];
  if (action === "check_in") {
    if (r.arrival > businessDate) return { ok: false, error: "early arrival requires approval" };
    const room = r.room;
    if (!room) return { ok: false, error: "no room assigned" };
    if (room.occupancy !== "vacant") return { ok: false, error: `room ${room.number} is occupied` };
    if (!["clean", "inspected"].includes(room.housekeeping)) return { ok: false, error: `room ${room.number} is ${room.housekeeping}` };
    if (room.maintenance !== "operational") return { ok: false, error: `room ${room.number} is ${room.maintenance}` };
    effects.push({ type: "room_update", room: room.number, patch: { occupancy: "occupied" } });
  }
  if (action === "check_out" && r.room) {
    effects.push({ type: "room_update", room: r.room.number, patch: { occupancy: "vacant", housekeeping: "dirty" } });
    effects.push({ type: "housekeeping_task", room: r.room.number, priority: "high" });
  }
  return { ok: true, status: t.to, effects };
}
