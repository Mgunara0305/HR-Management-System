"use server";

import { revalidatePath } from "next/cache";
import { headers } from "next/headers";
import { z } from "zod";

import { writeAudit } from "@/lib/audit";
import { getAdminSupabase } from "@/lib/database/admin";
import { getServerSupabase } from "@/lib/database/server";
import {
  AppError,
  fail,
  ok,
  toActionResult,
  type ActionResult,
} from "@/lib/errors";
import { getAccessContext } from "@/lib/permissions";
import {
  ALLOWED_MIME_TYPES,
  MAX_UPLOAD_BYTES,
  getSignedDocumentUrl,
  storeDocumentVersion,
} from "@/lib/storage/documents";
import {
  formDataToObject,
  optionalTrimmed,
  parseOrThrow,
  uuidSchema,
} from "@/lib/validation";

/**
 * Employee document server actions.
 *
 * Authorisation is NOT pre-checked in code: rows are written with the
 * caller's client and RLS decides (documents.manage, or self-upload into
 * categories flagged employee_can_upload). A 42501 denial maps onto the
 * DOCUMENT_ACCESS_DENIED code with a friendly message. File contents are
 * never logged or audited — only titles and category keys.
 */

const createDocumentSchema = z.object({
  employee_id: uuidSchema,
  category_id: uuidSchema,
  title: z
    .string()
    .trim()
    .min(1, "Title is required")
    .max(200, "Title must be 200 characters or fewer"),
  expiry_date: z
    .string()
    .trim()
    .regex(/^\d{4}-\d{2}-\d{2}$/, "Enter a valid date")
    .optional()
    .or(z.literal("").transform(() => undefined)),
});

const addVersionSchema = z.object({
  document_id: uuidSchema,
  note: optionalTrimmed,
});

/** Pull the upload out of the form and re-check size/type server-side. */
function requireFile(formData: FormData): File {
  const file = formData.get("file");
  if (!(file instanceof File) || file.size === 0) {
    throw new AppError("VALIDATION_ERROR", "Choose a file to upload.", {
      file: ["Choose a file to upload."],
    });
  }
  if (file.size > MAX_UPLOAD_BYTES) {
    throw new AppError("VALIDATION_ERROR", "Files must be 10 MB or smaller.", {
      file: ["Files must be 10 MB or smaller."],
    });
  }
  if (!ALLOWED_MIME_TYPES.has(file.type)) {
    throw new AppError(
      "VALIDATION_ERROR",
      "Unsupported file type. Allowed: PDF, JPEG, PNG, WebP, Word, Excel.",
      { file: ["Unsupported file type."] },
    );
  }
  return file;
}

async function requestIp(): Promise<string | null> {
  const h = await headers();
  return h.get("x-forwarded-for")?.split(",")[0]?.trim() ?? null;
}

function revalidateDocumentPages(employeeId: string): void {
  revalidatePath(`/employees/${employeeId}/documents`);
  revalidatePath("/my/documents");
}

/** Create a document and store its first version. */
export async function createDocumentAction(
  _prev: ActionResult | undefined,
  formData: FormData,
): Promise<ActionResult> {
  try {
    const ctx = await getAccessContext();
    const input = parseOrThrow(createDocumentSchema, formDataToObject(formData));
    const file = requireFile(formData);
    const supabase = await getServerSupabase();

    // RLS-checked reads: employee visibility gives us the company; the
    // category tells us whether an expiry date is compulsory.
    const [{ data: employee }, { data: category }] = await Promise.all([
      supabase
        .from("employees")
        .select("id, company_id")
        .eq("id", input.employee_id)
        .maybeSingle(),
      supabase
        .from("document_categories")
        .select("id, key, requires_expiry")
        .eq("id", input.category_id)
        .maybeSingle(),
    ]);
    if (!employee) return fail("NOT_FOUND", "Employee not found.");
    if (!category) return fail("NOT_FOUND", "Document category not found.");
    if (category.requires_expiry && !input.expiry_date) {
      return fail(
        "VALIDATION_ERROR",
        "This document category requires an expiry date.",
        { expiry_date: ["Expiry date is required for this category."] },
      );
    }

    // Insert with the USER client — RLS decides who may file documents here.
    // The id is generated up front instead of INSERT … RETURNING: the
    // documents_select policy calls a STABLE helper that reads the table
    // under the statement snapshot, so it cannot see the row being inserted
    // and RETURNING would always fail with 42501.
    const documentId = crypto.randomUUID();
    const { error: insertError } = await supabase.from("documents").insert({
      id: documentId,
      company_id: employee.company_id,
      employee_id: employee.id,
      category_id: category.id,
      title: input.title,
      expiry_date: input.expiry_date ?? null,
      created_by: ctx.userId,
    });
    if (insertError) {
      if (insertError?.code === "42501") {
        return fail(
          "DOCUMENT_ACCESS_DENIED",
          "You are not allowed to upload documents in this category for this employee.",
        );
      }
      return fail("INTERNAL_ERROR", "Could not create the document.");
    }

    try {
      await storeDocumentVersion({ documentId, file });
    } catch (err) {
      // Best effort: remove the empty shell so it does not linger. The user
      // client has no delete policy, so the service role cleans up the row
      // it can prove is still empty.
      await getAdminSupabase()
        .from("documents")
        .delete()
        .eq("id", documentId)
        .eq("current_version", 0);
      return toActionResult(err);
    }

    await writeAudit({
      action: "document.uploaded",
      entityType: "documents",
      entityId: documentId,
      companyId: employee.company_id,
      newValues: { title: input.title, category: category.key },
    });

    revalidateDocumentPages(employee.id);
    return ok(undefined);
  } catch (err) {
    return toActionResult(err);
  }
}

/** Add a new version to an existing document. */
export async function addVersionAction(
  _prev: ActionResult | undefined,
  formData: FormData,
): Promise<ActionResult> {
  try {
    await getAccessContext();
    const input = parseOrThrow(addVersionSchema, formDataToObject(formData));
    const file = requireFile(formData);
    const supabase = await getServerSupabase();

    const { data: doc } = await supabase
      .from("documents")
      .select("id, employee_id, company_id, title")
      .eq("id", input.document_id)
      .maybeSingle();
    if (!doc) return fail("NOT_FOUND", "Document not found.");

    const { versionNo } = await storeDocumentVersion({
      documentId: doc.id,
      file,
      note: input.note ?? null,
    });

    await writeAudit({
      action: "document.version_added",
      entityType: "documents",
      entityId: doc.id,
      companyId: doc.company_id,
      newValues: { title: doc.title, version_no: versionNo },
    });

    revalidateDocumentPages(doc.employee_id);
    return ok(undefined);
  } catch (err) {
    return toActionResult(err);
  }
}

/**
 * Issue a short-lived signed URL for a version the caller may see.
 * Never cached and never persisted — the URL expires in 60 seconds.
 */
export async function getDocumentUrlAction(
  versionId: string,
  action: "view" | "download",
): Promise<ActionResult<{ url: string; fileName: string; mimeType: string }>> {
  try {
    await getAccessContext();
    const id = parseOrThrow(uuidSchema, versionId);
    if (action !== "view" && action !== "download") {
      return fail("VALIDATION_ERROR", "Invalid document action.");
    }
    const data = await getSignedDocumentUrl({ versionId: id, action });
    return ok(data);
  } catch (err) {
    return toActionResult(err);
  }
}

/** Archive or restore a document (documents.manage holders only, via RLS). */
export async function archiveDocumentAction(
  documentId: string,
  restore: boolean,
): Promise<ActionResult> {
  try {
    const ctx = await getAccessContext();
    const id = parseOrThrow(uuidSchema, documentId);
    const supabase = await getServerSupabase();

    const { data: doc } = await supabase
      .from("documents")
      .select("id, employee_id, company_id, title")
      .eq("id", id)
      .maybeSingle();
    if (!doc) return fail("NOT_FOUND", "Document not found.");

    const { data: updated, error } = await supabase
      .from("documents")
      .update({
        status: restore ? "active" : "archived",
        archived_at: restore ? null : new Date().toISOString(),
        archived_by: restore ? null : ctx.userId,
      })
      .eq("id", id)
      .select("id");
    if (error) {
      if (error.code === "42501") {
        return fail(
          "DOCUMENT_ACCESS_DENIED",
          "Only document managers may archive or restore documents.",
        );
      }
      return fail("INTERNAL_ERROR", "Could not update the document.");
    }
    if (!updated || updated.length === 0) {
      // RLS filtered the row: the caller lacks documents.manage here.
      return fail(
        "DOCUMENT_ACCESS_DENIED",
        "Only document managers may archive or restore documents.",
      );
    }

    // Access trail entry (RLS-checked; failures must not undo the change).
    await supabase.from("document_access_logs").insert({
      document_id: id,
      user_id: ctx.userId,
      action: restore ? "restore" : "archive",
      ip_address: await requestIp(),
    });

    await writeAudit({
      action: restore ? "document.restored" : "document.archived",
      entityType: "documents",
      entityId: id,
      companyId: doc.company_id,
      newValues: { title: doc.title, status: restore ? "active" : "archived" },
    });

    revalidateDocumentPages(doc.employee_id);
    return ok(undefined);
  } catch (err) {
    return toActionResult(err);
  }
}
