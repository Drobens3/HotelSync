/**
 * Money INPUT helpers. Amounts typed by staff are converted from a decimal string to integer minor
 * units by string arithmetic only (no floats), then sent to the database, which validates again.
 * Authoritative balances are computed by the database; the browser only renders them.
 */

export const MAX_POSTING_MINOR = 100_000_000; // matches the post_charge / record_payment contract

/** Number of minor-unit digits for a currency (2 for USD, 0 for JPY). */
export function currencyDigits(currency: string): number {
  try {
    return new Intl.NumberFormat("en-US", { style: "currency", currency }).resolvedOptions().maximumFractionDigits ?? 2;
  } catch {
    return 2;
  }
}

export type ParsedAmount = { ok: true; minor: number } | { ok: false; error: string };

/**
 * Parse "12", "12.5", "12.50", "12,50", "0.99" into minor units. Rejects empty input, negatives,
 * exponent notation, more fractional digits than the currency allows, zero and values over the limit.
 */
export function parseAmountToMinor(input: string, digits = 2): ParsedAmount {
  const raw = input.trim().replace(/\s/g, "");
  if (!raw) return { ok: false, error: "Enter an amount." };
  const m = /^(\d{1,9})(?:[.,](\d+))?$/.exec(raw);
  if (!m) return { ok: false, error: "Enter a positive amount using digits and one decimal point, for example 25.00." };
  const whole = m[1];
  const frac = m[2] ?? "";
  if (frac.length > digits) return { ok: false, error: `Use at most ${digits} decimal place${digits === 1 ? "" : "s"}.` };
  const minorStr = whole + frac.padEnd(digits, "0");
  const minor = Number(minorStr.replace(/^0+(?=\d)/, ""));
  if (!Number.isSafeInteger(minor)) return { ok: false, error: "That amount is too large." };
  if (minor < 1) return { ok: false, error: "The amount must be greater than zero." };
  if (minor > MAX_POSTING_MINOR) return { ok: false, error: "The amount is above the allowed maximum for a single posting." };
  return { ok: true, minor };
}

/** Integer minor units -> plain decimal string for an input field ("1234" -> "12.34"). */
export function minorToInputString(minor: number, digits = 2): string {
  if (!Number.isInteger(minor) || minor < 0) return "";
  if (digits === 0) return String(minor);
  const s = String(minor).padStart(digits + 1, "0");
  return `${s.slice(0, -digits)}.${s.slice(-digits)}`;
}

/** Mirrors the database CHECK: any run of 13+ digits (spaces/dashes allowed between digits) is refused. */
const CARD_RUN = /(\d[ -]?){13,}/;
export function containsCardNumber(text: string): boolean {
  return CARD_RUN.test(text);
}

export const CARD_HINT = "Never enter card numbers. Use only a terminal or transfer reference.";
export const CARD_ERROR = "This looks like a card number. Card numbers must never be entered here.";
