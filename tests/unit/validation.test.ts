import { describe, expect, it } from "vitest";

import {
  codeSchema,
  uuidSchema,
  emailSchema,
  formDataToObject,
  nameSchema,
  parseOrThrow,
} from "@/lib/validation";
import { AppError } from "@/lib/errors";
import { z } from "zod";

describe("codeSchema", () => {
  it("accepts alphanumeric codes with hyphens and underscores", () => {
    expect(codeSchema.parse("HR-01_A")).toBe("HR-01_A");
  });

  it("rejects empty and over-long codes", () => {
    expect(codeSchema.safeParse("").success).toBe(false);
    expect(codeSchema.safeParse("X".repeat(21)).success).toBe(false);
  });

  it("rejects codes with spaces or special characters", () => {
    expect(codeSchema.safeParse("HR 01").success).toBe(false);
    expect(codeSchema.safeParse("HR;DROP").success).toBe(false);
  });
});

describe("emailSchema", () => {
  it("normalises to lowercase", () => {
    expect(emailSchema.parse("USER@Example.COM ")).toBe("user@example.com");
  });

  it("rejects invalid addresses", () => {
    expect(emailSchema.safeParse("not-an-email").success).toBe(false);
  });
});

describe("parseOrThrow", () => {
  const schema = z.object({ name: nameSchema, code: codeSchema });

  it("returns parsed data on success", () => {
    expect(parseOrThrow(schema, { name: " HR ", code: "HR" })).toEqual({
      name: "HR",
      code: "HR",
    });
  });

  it("throws AppError with per-field messages on failure", () => {
    try {
      parseOrThrow(schema, { name: "", code: "bad code" });
      expect.unreachable("should have thrown");
    } catch (err) {
      expect(err).toBeInstanceOf(AppError);
      const appErr = err as AppError;
      expect(appErr.code).toBe("VALIDATION_ERROR");
      expect(appErr.fieldErrors?.name?.length).toBeGreaterThan(0);
      expect(appErr.fieldErrors?.code?.length).toBeGreaterThan(0);
    }
  });
});

describe("formDataToObject", () => {
  it("collects string entries and ignores files", () => {
    const fd = new FormData();
    fd.set("a", "1");
    fd.set("b", "two");
    fd.set("file", new Blob(["x"]));
    expect(formDataToObject(fd)).toEqual({ a: "1", b: "two" });
  });
});

describe("uuidSchema", () => {
  it("accepts RFC-4122 UUIDs and Postgres-valid synthetic ids", () => {
    expect(
      uuidSchema.safeParse("6c84fb90-12c4-11e1-840d-7b25c5ee775a").success,
    ).toBe(true);
    // Development seed ids are valid Postgres uuids but not RFC-4122 v4.
    expect(
      uuidSchema.safeParse("22222222-2222-2222-2222-222222222212").success,
    ).toBe(true);
  });

  it("rejects non-uuid strings", () => {
    expect(uuidSchema.safeParse("not-a-uuid").success).toBe(false);
    expect(uuidSchema.safeParse("22222222222222222222222222222212").success).toBe(false);
  });
});
