/**
 * Shared formatting helpers and labels for the leave UI. Plain functions and
 * constants only — safe to import from both server and client components.
 */

export function formatDate(value: string | null | undefined): string {
  if (!value) return "—";
  return new Date(`${value.slice(0, 10)}T00:00:00Z`).toLocaleDateString(
    "en-GB",
    { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" },
  );
}

export function formatDays(value: number): string {
  return new Intl.NumberFormat("en-GB", { maximumFractionDigits: 2 }).format(
    value,
  );
}

/** Signed ledger amount: credits get an explicit plus sign. */
export function signedAmount(value: number): string {
  return value > 0 ? `+${formatDays(value)}` : formatDays(value);
}

export function humanise(value: string | null | undefined): string {
  return value ? value.replaceAll("_", " ") : "—";
}

export const EXCLUSION_LABELS: Record<string, string> = {
  weekend_or_rest_day: "Weekend / rest day",
  public_holiday: "Public holiday",
  shutdown: "Company shutdown",
  special_non_working: "Special non-working day",
};

export const LEAVE_STATUS_LABELS: Record<string, string> = {
  pending: "Pending approval",
  pending_hr: "Pending HR",
  returned: "Returned",
  approved: "Approved",
  rejected: "Rejected",
  cancel_pending: "Cancellation pending",
  cancelled: "Cancelled",
};

export const LEAVE_STATUS_BADGES: Record<
  string,
  "default" | "secondary" | "destructive" | "outline"
> = {
  pending: "secondary",
  pending_hr: "secondary",
  returned: "outline",
  approved: "default",
  rejected: "destructive",
  cancel_pending: "secondary",
  cancelled: "outline",
};

export const TXN_LABELS: Record<string, string> = {
  opening_balance: "Opening balance",
  accrual: "Accrual",
  annual_entitlement: "Annual entitlement",
  carry_forward: "Carry-forward",
  carry_forward_expiry: "Carry-forward expiry",
  pending_reservation: "Pending reservation",
  reservation_release: "Reservation released",
  approved_deduction: "Leave taken",
  cancellation_reversal: "Cancellation reversal",
  manual_credit: "Manual credit",
  manual_debit: "Manual debit",
  encashment: "Encashment",
  adjustment_reversal: "Adjustment reversal",
  termination_adjustment: "Termination adjustment",
  import_adjustment: "Imported adjustment",
  toil_credit: "TOIL credit",
  expiry: "Expiry",
};
