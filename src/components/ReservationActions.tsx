import { useEffect, useState } from "react";
import { Alert, Button, SelectField, TextField } from "./ui";
import { formatMoney, roomStatusLabel } from "../lib/format";
import { friendlyOpError } from "../lib/opErrors";
import { assignRoom, cancelReservation, checkInReservation, checkOutReservation, fetchAssignableRooms, fetchBalances, markNoShow } from "../lib/ops";
import { canOperateFrontDesk } from "../lib/roles";
import type { MemberRole, ReservationRow, RoomRow } from "../lib/types";
import { Link } from "react-router-dom";

type Panel = null | "assign" | "checkin" | "cancel" | "noshow";

/** Which actions are offered for a reservation (pure; unit-tested). The server re-checks every rule. */
export function availableActions(r: Pick<ReservationRow, "status" | "check_in" | "room_id">, role: MemberRole | null | undefined, businessDate: string) {
  const fo = canOperateFrontDesk(role);
  const open = r.status === "pending" || r.status === "confirmed";
  return {
    assign: fo && open,
    checkIn: fo && r.status === "confirmed" && r.check_in === businessDate,
    noShow: fo && open && businessDate >= r.check_in,
    cancel: fo && open,
    checkOut: fo && r.status === "checked_in",
  };
}

export function ReservationActions({
  reservation: r,
  role,
  propertyId,
  businessDate,
  balanceMinor,
  onDone,
}: {
  reservation: ReservationRow;
  role: MemberRole | null | undefined;
  propertyId: string;
  businessDate: string;
  /** known folio balance (minor units) or undefined when it must be fetched on demand */
  balanceMinor?: number;
  onDone: (message: string) => void;
}) {
  const a = availableActions(r, role, businessDate);
  const [panel, setPanel] = useState<Panel>(null);
  const [rooms, setRooms] = useState<RoomRow[] | null>(null);
  const [roomId, setRoomId] = useState("");
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [blocked, setBlocked] = useState<number | null>(null);

  useEffect(() => {
    if (panel !== "assign" && panel !== "checkin") return;
    let cancelled = false;
    setRooms(null);
    setRoomId("");
    fetchAssignableRooms(propertyId, r, r.check_in <= businessDate)
      .then((x) => !cancelled && setRooms(x))
      .catch((e) => !cancelled && (setError(friendlyOpError(e, "We could not load the rooms.")), setRooms([])));
    return () => {
      cancelled = true;
    };
  }, [panel, propertyId, r, businessDate]);

  if (!Object.values(a).some(Boolean)) {
    if (canOperateFrontDesk(role) && r.status === "confirmed" && r.check_in > businessDate) {
      return <span className="text-sm text-muted">Check-in opens on the arrival date.</span>;
    }
    return null;
  }

  async function run(fn: () => Promise<string | void>) {
    setBusy(true);
    setError(null);
    try {
      const msg = await fn();
      setPanel(null);
      setReason("");
      onDone(msg || "Done.");
    } catch (e) {
      setError(friendlyOpError(e, "That action could not be completed."));
    } finally {
      setBusy(false);
    }
  }

  const guest = r.guest ? `${r.guest.first_name} ${r.guest.last_name}` : "guest";
  const open = (p: Panel) => {
    setError(null);
    setBlocked(null);
    setPanel(panel === p ? null : p);
  };

  async function tryCheckOut() {
    setError(null);
    setBlocked(null);
    setBusy(true);
    try {
      const bal = balanceMinor ?? (await fetchBalances([r.id]))[r.id] ?? 0;
      if (bal !== 0) {
        setBlocked(bal);
        return;
      }
      const res = await checkOutReservation(r.id);
      onDone(`${guest} checked out. Room ${r.room_number ?? ""} is now dirty and a cleaning task was created${res.housekeeping_task_id ? "" : ""}.`);
    } catch (e) {
      setError(friendlyOpError(e, "Check-out could not be completed."));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-2">
      <div className="flex flex-wrap gap-2">
        {a.assign && (
          <Button variant="secondary" aria-expanded={panel === "assign"} onClick={() => open("assign")}>
            {r.room_id ? "Change room" : "Assign room"}
            <span className="sr-only"> for {guest}</span>
          </Button>
        )}
        {a.checkIn &&
          (r.room_id ? (
            <Button loading={busy && panel === null} onClick={() => void run(async () => { await checkInReservation(r.id); return `${guest} is checked in to room ${r.room_number ?? ""}.`; })}>
              Check in<span className="sr-only"> {guest}</span>
            </Button>
          ) : (
            <Button aria-expanded={panel === "checkin"} onClick={() => open("checkin")}>
              Check in<span className="sr-only"> {guest}</span>
            </Button>
          ))}
        {a.checkOut && (
          <Button loading={busy} onClick={() => void tryCheckOut()}>
            Check out<span className="sr-only"> {guest}</span>
          </Button>
        )}
        {a.noShow && (
          <Button variant="secondary" aria-expanded={panel === "noshow"} onClick={() => open("noshow")}>
            No-show<span className="sr-only"> {guest}</span>
          </Button>
        )}
        {a.cancel && (
          <Button variant="secondary" aria-expanded={panel === "cancel"} onClick={() => open("cancel")}>
            Cancel<span className="sr-only"> reservation of {guest}</span>
          </Button>
        )}
      </div>

      {blocked !== null && (
        <Alert tone="warn">
          Check-out is blocked: the folio balance is {formatMoney(blocked, r.currency)}. It must be zero.{" "}
          <Link to={`/reservations/${r.id}`} className="font-semibold underline">
            Open the folio
          </Link>{" "}
          to record a payment.
        </Alert>
      )}
      {error && <Alert>{error}</Alert>}

      {(panel === "assign" || panel === "checkin") && (
        <div className="space-y-2 rounded-xl border border-line bg-surface-2 p-3">
          {rooms === null ? (
            <p className="text-sm text-muted" role="status">Loading rooms…</p>
          ) : rooms.length === 0 ? (
            <Alert tone="warn">No {r.type_name ?? "matching"} room is free and ready for these dates. Ask housekeeping to clean one, or change the room type.</Alert>
          ) : (
            <SelectField label={`Room for ${guest} (${r.type_name ?? "room"})`} value={roomId} onChange={(e) => setRoomId(e.target.value)}>
              <option value="">Select a room…</option>
              {rooms.map((x) => (
                <option key={x.id} value={x.id}>
                  {x.number} · floor {x.floor ?? "-"} · {roomStatusLabel(x.status)}
                </option>
              ))}
            </SelectField>
          )}
          <div className="flex gap-2">
            <Button
              disabled={!roomId}
              loading={busy}
              onClick={() =>
                void run(async () => {
                  const room = rooms?.find((x) => x.id === roomId);
                  if (panel === "assign") {
                    await assignRoom(r.id, roomId);
                    return `Room ${room?.number ?? ""} assigned to ${guest}.`;
                  }
                  await checkInReservation(r.id, roomId);
                  return `${guest} is checked in to room ${room?.number ?? ""}.`;
                })
              }
            >
              {panel === "assign" ? "Assign room" : "Check in"}
              <span className="sr-only"> selected room</span>
            </Button>
            <Button variant="ghost" onClick={() => setPanel(null)}>
              Close
            </Button>
          </div>
        </div>
      )}

      {panel === "cancel" && (
        <form
          className="space-y-2 rounded-xl border border-line bg-surface-2 p-3"
          onSubmit={(e) => {
            e.preventDefault();
            if (reason.trim().length < 3) return setError("Enter a reason of at least 3 characters.");
            void run(async () => {
              await cancelReservation(r.id, reason);
              return `Reservation ${r.confirmation_code} cancelled.`;
            });
          }}
        >
          <TextField label="Reason for cancellation (3-200 characters)" value={reason} maxLength={200} onChange={(e) => setReason(e.target.value)} />
          <div className="flex gap-2">
            <Button type="submit" loading={busy}>
              Confirm cancellation
            </Button>
            <Button type="button" variant="ghost" onClick={() => setPanel(null)}>
              Keep reservation
            </Button>
          </div>
        </form>
      )}

      {panel === "noshow" && (
        <div className="space-y-2 rounded-xl border border-line bg-surface-2 p-3">
          <p className="text-sm">Mark {guest} as a no-show? This ends the reservation and cannot be undone.</p>
          <div className="flex gap-2">
            <Button
              loading={busy}
              onClick={() =>
                void run(async () => {
                  await markNoShow(r.id);
                  return `${guest} marked as no-show.`;
                })
              }
            >
              Confirm no-show
            </Button>
            <Button variant="ghost" onClick={() => setPanel(null)}>
              Keep reservation
            </Button>
          </div>
        </div>
      )}
    </div>
  );
}
