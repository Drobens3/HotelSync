/**
 * Map the fixed error strings of the Phase 4 RPC contract (docs/DATABASE.md) to friendly text.
 * Unknown messages are never reflected to the user (fallback only).
 */
const MAP: Array<[RegExp, string]> = [
  [/^authentication required/i, "Your session has expired. Please sign in again."],
  [/^insufficient privileges/i, "Your role is not allowed to do this."],
  [/^property not found/i, "That property was not found."],
  [/^reservation not found/i, "That reservation was not found."],
  [/^room not found/i, "That room was not found."],
  [/^room type not found/i, "That room type was not found."],
  [/^guest not found/i, "That guest was not found."],
  [/^folio not found/i, "There is no folio for this reservation yet. It opens at check-in."],
  [/^task not found/i, "That task was not found."],
  [/check-out must be after check-in/i, "The check-out date must be after the check-in date."],
  [/stays are limited to 60 nights/i, "Stays are limited to 60 nights."],
  [/check-in date is in the past/i, "The check-in date cannot be in the past."],
  [/check-in date is too far in the future/i, "The check-in date is too far in the future."],
  [/invalid number of guests/i, "Check the number of adults and children."],
  [/invalid reservation source/i, "The booking source is not valid."],
  [/provide either guest details or a guest id/i, "Choose an existing guest or enter new guest details."],
  [/guest first and last name are required/i, "Enter the guest's first and last name (1-80 characters each)."],
  [/invalid guest email/i, "The guest email address is not valid."],
  [/invalid guest phone/i, "The guest phone number is not valid."],
  [/invalid guest details/i, "The guest details are not valid."],
  [/party exceeds room type capacity/i, "That party is too large for this room type. Choose another type or fewer guests."],
  [/no availability for the selected room type and dates/i, "No rooms of that type are left for those dates. Search again."],
  [/room is not available for the selected dates/i, "That room is already booked for these dates. Choose another room."],
  [/room is out of service/i, "That room is out of service."],
  [/room is occupied; use check-out/i, "This room is occupied. Check the guest out first."],
  [/room is occupied/i, "That room is occupied."],
  [/room is not clean/i, "That room is not clean yet. Choose a clean or inspected room, or have it cleaned first."],
  [/room does not belong to the (selected|reserved) room type/i, "That room is not of the reserved room type."],
  [/a reason of 3-200 characters is required/i, "Enter a reason of 3 to 200 characters."],
  [/text fields must not contain card numbers/i, "Card numbers must never be entered. Remove the long number and try again."],
  [/reservation cannot be cancelled in its current status/i, "This reservation can no longer be cancelled."],
  [/reservation cannot be changed in its current status/i, "This reservation can no longer be changed."],
  [/reservation cannot be marked as no-show in its current status/i, "This reservation cannot be marked as no-show."],
  [/arrival date has not been reached/i, "The arrival date has not been reached, so it cannot be a no-show yet."],
  [/only confirmed reservations can be checked in/i, "Only confirmed reservations can be checked in."],
  [/check-in is only allowed on the arrival date/i, "Check-in is only possible on the arrival date."],
  [/the stay has already ended/i, "The stay has already ended."],
  [/a room must be assigned before check-in/i, "Assign a room before checking in."],
  [/only checked-in reservations can be checked out/i, "Only checked-in guests can be checked out."],
  [/folio balance must be zero before check-out/i, "The folio balance must be zero before check-out. Record a payment or an adjustment first."],
  [/folio is closed/i, "The folio is closed, so charges can no longer be posted."],
  [/amount must be between 1 and 100000000 minor units/i, "The amount is outside the allowed range."],
  [/invalid charge category/i, "Choose a valid charge category."],
  [/invalid payment method/i, "Choose a valid payment method."],
  [/payment exceeds the folio balance/i, "The payment is more than the balance due."],
  [/refund exceeds the amount paid/i, "The refund is more than the amount paid."],
  [/description must be 1-200 characters/i, "Enter a description of 1 to 200 characters."],
  [/reference is too long/i, "The reference is too long."],
  [/idempotency key was already used for a different posting/i, "This posting conflicts with an earlier one. Reload the folio and try again."],
  [/invalid idempotency key/i, "The posting could not be validated. Reload the page and try again."],
  [/invalid room status/i, "That room status is not valid."],
  [/invalid reason/i, "Enter a valid reason."],
  [/invalid task type/i, "That task type is not valid."],
  [/invalid notes/i, "The notes are not valid."],
  [/assignee is not eligible/i, "That person cannot be assigned housekeeping tasks."],
  [/an open task of this type already exists for the room/i, "This room already has an open task of that type."],
  [/task cannot be started in its current status/i, "This task cannot be started any more."],
  [/task is already completed/i, "This task is already completed."],
  [/failed to fetch|networkerror|load failed/i, "Cannot reach the server. Check your connection and try again."],
  [/jwt expired/i, "Your session has expired. Please sign in again."],
];

export function friendlyOpError(err: unknown, fallback = "Something went wrong. Please try again."): string {
  const msg =
    err && typeof err === "object" && "message" in err && typeof (err as { message: unknown }).message === "string"
      ? (err as { message: string }).message
      : "";
  if (!msg) return fallback;
  for (const [re, text] of MAP) if (re.test(msg)) return text;
  return fallback;
}
