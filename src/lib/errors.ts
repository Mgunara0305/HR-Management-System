/**
 * Stable application error codes. Server actions never leak SQL, stack
 * traces, or restricted fields — they map failures onto these codes.
 */

export const ERROR_CODES = [
  "UNAUTHENTICATED",
  "FORBIDDEN",
  "VALIDATION_ERROR",
  "NOT_FOUND",
  "CONFLICT",
  "INSUFFICIENT_LEAVE_BALANCE",
  "PAYROLL_LOCKED",
  "OUTSIDE_APPROVAL_SCOPE",
  "DOCUMENT_ACCESS_DENIED",
  "DEPENDENCY_INCOMPLETE",
  "INTEGRATION_UNAVAILABLE",
  "NOT_CONFIGURED",
  "INTERNAL_ERROR",
] as const;

export type ErrorCode = (typeof ERROR_CODES)[number];

export class AppError extends Error {
  readonly code: ErrorCode;
  /** Optional field-level validation details, safe to show the user. */
  readonly fieldErrors?: Record<string, string[]>;

  constructor(
    code: ErrorCode,
    message: string,
    fieldErrors?: Record<string, string[]>,
  ) {
    super(message);
    this.name = "AppError";
    this.code = code;
    this.fieldErrors = fieldErrors;
  }
}

/** Uniform result shape returned by every server action. */
export type ActionResult<T = undefined> =
  | { ok: true; data: T }
  | {
      ok: false;
      code: ErrorCode;
      message: string;
      fieldErrors?: Record<string, string[]>;
    };

export function ok<T>(data: T): ActionResult<T> {
  return { ok: true, data };
}

export function fail<T = undefined>(
  code: ErrorCode,
  message: string,
  fieldErrors?: Record<string, string[]>,
): ActionResult<T> {
  return { ok: false, code, message, fieldErrors };
}

/**
 * Convert any thrown value into a safe ActionResult. Unexpected errors are
 * reported generically; details go to the server log only.
 */
export function toActionResult<T>(error: unknown): ActionResult<T> {
  if (error instanceof AppError) {
    return fail(error.code, error.message, error.fieldErrors);
  }
  return fail("INTERNAL_ERROR", "Something went wrong. Please try again.");
}
