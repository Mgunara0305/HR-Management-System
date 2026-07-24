import { describe, expect, it } from "vitest";

import { redact } from "@/lib/logging";

describe("redact", () => {
  it("masks sensitive keys at any depth", () => {
    const input = {
      user: "u-1",
      national_id: "63-123456A70",
      bank_account: "0123456789",
      nested: {
        salary: 5000,
        medical_notes: "confidential",
        fine: "ok",
      },
    };
    const output = redact(input) as Record<string, unknown>;
    expect(output.national_id).toBe("[redacted]");
    expect(output.bank_account).toBe("[redacted]");
    const nested = output.nested as Record<string, unknown>;
    expect(nested.salary).toBe("[redacted]");
    expect(nested.medical_notes).toBe("[redacted]");
    expect(nested.fine).toBe("ok");
    expect(output.user).toBe("u-1");
  });

  it("masks secrets, tokens, and passwords", () => {
    const output = redact({
      password: "x",
      api_key: "y",
      access_token: "z",
      client_secret: "s",
    }) as Record<string, unknown>;
    expect(Object.values(output)).toEqual([
      "[redacted]",
      "[redacted]",
      "[redacted]",
      "[redacted]",
    ]);
  });

  it("handles arrays and primitives", () => {
    expect(redact([1, "a", null])).toEqual([1, "a", null]);
    expect(redact("plain")).toBe("plain");
    expect(redact(null)).toBeNull();
  });
});
