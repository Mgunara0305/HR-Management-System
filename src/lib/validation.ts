import { z } from "zod";

import { AppError } from "@/lib/errors";

/**
 * Validate arbitrary input against a zod schema, converting failures into a
 * VALIDATION_ERROR AppError carrying safe field-level messages.
 */
export function parseOrThrow<S extends z.ZodType>(
  schema: S,
  input: unknown,
): z.infer<S> {
  const result = schema.safeParse(input);
  if (!result.success) {
    const fieldErrors: Record<string, string[]> = {};
    for (const issue of result.error.issues) {
      const path = issue.path.join(".") || "_root";
      (fieldErrors[path] ??= []).push(issue.message);
    }
    throw new AppError(
      "VALIDATION_ERROR",
      "Please correct the highlighted fields.",
      fieldErrors,
    );
  }
  return result.data;
}

/** Convert a FormData object into a plain record for zod parsing. */
export function formDataToObject(formData: FormData): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [key, value] of formData.entries()) {
    if (typeof value === "string") out[key] = value;
  }
  return out;
}

// Shared field schemas -------------------------------------------------------

export const uuidSchema = z.uuid({ message: "Invalid identifier" });

export const codeSchema = z
  .string()
  .trim()
  .min(1, "Code is required")
  .max(20, "Code must be 20 characters or fewer")
  .regex(
    /^[A-Za-z0-9_-]+$/,
    "Use only letters, numbers, hyphens, and underscores",
  );

export const nameSchema = z
  .string()
  .trim()
  .min(1, "Name is required")
  .max(150, "Name must be 150 characters or fewer");

export const emailSchema = z
  .string()
  .trim()
  .toLowerCase()
  .pipe(z.email({ message: "Enter a valid email address" }));

export const optionalTrimmed = z
  .string()
  .trim()
  .max(500)
  .transform((v) => (v === "" ? null : v))
  .nullable()
  .optional();
