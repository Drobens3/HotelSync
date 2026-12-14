import { useState } from "react";
import { Alert, Button, SelectField, TextField } from "./ui";
import { roomStatusLabel } from "../lib/format";
import { friendlyOpError } from "../lib/opErrors";
import { updateRoomStatus } from "../lib/ops";
import { allowedRoomTransitions, needsReason } from "../lib/roles";
import type { MemberRole, RoomStatus } from "../lib/types";

/** Role-aware room status change (update_room_status). Renders nothing when the role has no options. */
export function RoomStatusControl({
  room,
  role,
  onChanged,
  onClose,
}: {
  room: { id: string; number: string; status: RoomStatus };
  role: MemberRole | null | undefined;
  onChanged: (message: string) => void;
  onClose?: () => void;
}) {
  const options = allowedRoomTransitions(role, room.status);
  const [target, setTarget] = useState<RoomStatus | "">(options.length === 1 ? options[0] : "");
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (options.length === 0) {
    return <p className="text-sm text-muted">{room.status === "occupied" ? "Occupied rooms change through check-out." : "Your role cannot change this room's status."}</p>;
  }
  const reasonNeeded = target !== "" && needsReason(target);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!target) return;
    if (reasonNeeded && reason.trim().length < 3) {
      setError("Enter a reason of at least 3 characters.");
      return;
    }
    setBusy(true);
    setError(null);
    try {
      await updateRoomStatus(room.id, target, reasonNeeded ? reason : undefined);
      onChanged(`Room ${room.number} is now ${roomStatusLabel(target).toLowerCase()}.`);
      onClose?.();
    } catch (err) {
      setError(friendlyOpError(err, "The room status could not be changed."));
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={(e) => void submit(e)} className="grid gap-3 sm:grid-cols-[1fr_1fr_auto] sm:items-end" aria-label={`Change status of room ${room.number}`}>
      <SelectField label={`New status for room ${room.number}`} value={target} onChange={(e) => setTarget(e.target.value as RoomStatus)}>
        <option value="">Choose…</option>
        {options.map((s) => (
          <option key={s} value={s}>
            {roomStatusLabel(s)}
          </option>
        ))}
      </SelectField>
      {reasonNeeded ? <TextField label="Reason (3-200 characters)" value={reason} maxLength={200} onChange={(e) => setReason(e.target.value)} /> : <div />}
      <div className="flex gap-2">
        <Button type="submit" loading={busy} disabled={!target}>
          Apply
        </Button>
        {onClose && (
          <Button type="button" variant="ghost" onClick={onClose}>
            Cancel
          </Button>
        )}
      </div>
      {error && (
        <div className="sm:col-span-3">
          <Alert>{error}</Alert>
        </div>
      )}
    </form>
  );
}
