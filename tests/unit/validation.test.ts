import { describe, expect, it } from "vitest";

import {
  codeSchema,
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
