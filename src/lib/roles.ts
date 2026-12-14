import type { MemberRole, RoomStatus } from "./types";

/** UI capability helpers. UI hiding only: the database (RLS + RPC role checks) is the real authority. */

type R = MemberRole | null | undefined;

/** Owner, manager, front desk: run reservations and the front desk (ADR-014 "FO"). */
export const canOperateFrontDesk = (r: R): boolean => r === "owner" || r === "manager" || r === "front_desk";
/** Roles allowed to read guest PII, reservations and folios (ADR-014). */
export const canReadGuestData = (r: R): boolean => canOperateFrontDesk(r) || r === "accountant";
export const canPostFolio = (r: R): boolean => canReadGuestData(r);
export const canWorkTasks = (r: R): boolean => canOperateFrontDesk(r) || r === "housekeeping";

const HK_NEXT: Partial<Record<RoomStatus, RoomStatus>> = { dirty: "clean", clean: "inspected" };
const FO_TARGETS: RoomStatus[] = ["available", "dirty", "clean", "inspected", "out_of_order", "out_of_service"];

/** Statuses a role may set from the current one (update_room_status contract). Occupied is never changeable by hand. */
export function allowedRoomTransitions(role: R, current: RoomStatus): RoomStatus[] {
  if (current === "occupied") return [];
  if (canOperateFrontDesk(role)) return FO_TARGETS.filter((s) => s !== current);
  if (role === "housekeeping") {
    const next = HK_NEXT[current];
    return next ? [next] : [];
  }
  return [];
}

export const needsReason = (s: RoomStatus): boolean => s === "out_of_order" || s === "out_of_service";
