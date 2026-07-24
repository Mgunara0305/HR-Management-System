import { describe, expect, it } from "vitest";

import { AppError, fail, ok, toActionResult } from "@/lib/errors";

describe("ActionResult helpers", () => {
  it("ok wraps data", () => {
    expect(ok({ id: "1" })).toEqual({ ok: true, data: { id: "1" } });
  });

  it("fail carries code, message, and field errors", () => {
    const result = fail("VALIDATION_ERROR", "Bad input", { name: ["Required"] });
    expect(result).toEqual({
      ok: false,
      code: "VALIDATION_ERROR",
      message: "Bad input",
      fieldErrors: { name: ["Required"] },
    });
  });
});

describe("toActionResult", () => {
  it("preserves AppError codes and messages", () => {
    const result = toActionResult(
      new AppError("FORBIDDEN", "No permission"),
    );
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.code).toBe("FORBIDDEN");
      expect(result.message).toBe("No permission");
    }
  });

  it("maps unknown errors to a generic INTERNAL_ERROR without leaking details", () => {
    const result = toActionResult(
      new Error("connection to db 10.0.0.1 failed: SELECT * FROM secrets"),
    );
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.code).toBe("INTERNAL_ERROR");
      expect(result.message).not.toContain("SELECT");
      expect(result.message).not.toContain("10.0.0.1");
    }
  });
});
