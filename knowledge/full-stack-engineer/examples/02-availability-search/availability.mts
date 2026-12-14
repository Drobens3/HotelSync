// Availability search with half-open date intervals [arrival, departure).
export interface Stay { roomId: string; arrival: string; departure: string; status: string }
export interface RoomRow { id: string; number: string; type: string; maintenance: string }
const BLOCKING = new Set(["pending", "confirmed", "checked_in"]);
export const overlaps = (a1: string, d1: string, a2: string, d2: string) => a1 < d2 && a2 < d1;
export function availableRooms(rooms: RoomRow[], stays: Stay[], arrival: string, departure: string, type?: string) {
  if (!(arrival < departure)) throw new Error("departure must be after arrival");
  return rooms.filter((r) => (!type || r.type === type) && r.maintenance !== "out_of_service" &&
    !stays.some((s) => s.roomId === r.id && BLOCKING.has(s.status) && overlaps(arrival, departure, s.arrival, s.departure)));
}
