"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";

import { writeAudit } from "@/lib/audit";
import { getAdminSupabase } from "@/lib/database/admin";
import { getServerSupabase } from "@/lib/database/server";
import { fail, ok, toActionResult, type ActionResult } from "@/lib/errors";
import { getAccessContext } from "@/lib/permissions";
import { storeDocumentVersion } from "@/lib/storage/documents";
import { formDataToObject, parseOrThrow, uuidSchema } from "@/lib/validation";

/**
 * Leave UI support actions: the pre-submission day preview and the
 * supporting-document upload. Writes are RLS-checked — the preview RPC and
 * the documents insert both run with the caller's client.
 */

/** One row of the pre-submission chargeability preview. */
export type LeavePreviewDay = {
  day: string;
  portion: number;
  chargeable: boolean;
  exclusionReason: string | null;
};

const previewSchema = z.object({
  employee_id: uuidSchema,
  leave_type_id: uuidSchema,
  start_date: z.iso.date({ message: "Enter a valid start date" }),
  end_date: z.iso.date({ message: "Enter a valid end date" }),
  start_half: z.enum(["full", "pm"]),
  end_half: z.enum(["full", "am"]),
});

/** Preview per-day chargeability for a leave window via calc_leave_days. */
export async function previewLeaveDaysAction(
  employeeId: string,
  leaveTypeId: string,
  startDate: string,
  endDate: string,
  startHalf: "full" | "pm",
  endHalf: "full" | "am",
): Promise<ActionResult<{ days: LeavePreviewDay[]; total: number }>> {
  try {
    await getAccessContext();
    const input = parseOrThrow(previewSchema, {
      employee_id: employeeId,
      leave_type_id: leaveTypeId,
      start_date: startDate,
      end_date: endDate,
      start_half: startHalf,
      end_half: endHalf,
    });
    if (input.end_date < input.start_date) {
      return fail(
        "VALIDATION_ERROR",
        "The end date must be on or after the start date.",
      );
    }
    const spanDays =
      (Date.parse(`${input.end_date}T00:00:00Z`) -
        Date.parse(`${input.start_date}T00:00:00Z`)) /
      86_400_000;
    if (spanDays > 366) {
      return fail(
        "VALIDATION_ERROR",
        "A single request cannot span more than a year.",
      );
    }

    const supabase = await getServerSupabase();
    const { data, error } = await supabase.rpc("calc_leave_days", {
      p_employee: input.employee_id,
      p_leave_type: input.leave_type_id,
      p_start: input.start_date,
      p_end: input.end_date,
      p_start_half: input.start_half,
      p_end_half: input.end_half,
    });
    if (error) {
      if (error.code === "42501") {
        return fail("FORBIDDEN", "You are not permitted to preview leave for this employee.");
      }
      return fail(
        "VALIDATION_ERROR",
        error.message?.replace(/^.*?: /, "") ?? "The preview could not be calculated.",
      );
    }

    const days: LeavePreviewDay[] = (data ?? []).map((d) => ({
      day: d.day,
      portion: Number(d.portion),
      chargeable: d.chargeable,
      exclusionReason: d.exclusion_reason ?? null,
    }));
    const total = days.reduce(
      (sum, d) => (d.chargeable ? sum + d.portion : sum),
      0,
    );
    return ok({ days, total: Math.round(total * 100) / 100 });
  } catch (err) {
    return toActionResult(err);
  }
}

const leaveDocumentSchema = z.object({
  employee_id: uuidSchema,
  title: z
    .string()
    .trim()
    .min(1, "Title is required")
    .max(200, "Title must be 200 characters or fewer"),
});

/**
 * Upload a leave supporting document and RETURN its id so the request can
 * reference it (createDocumentAction does not return the id). Mirrors that
 * action: RLS decides the write, the id is pre-generated because the
 * documents_select policy cannot see the row inside its own INSERT
 * statement, and a failed storage write removes the empty shell.
 */
export async function createLeaveDocumentAction(
  formData: FormData,
): Promise<ActionResult<{ documentId: string }>> {
  try {
    const ctx = await getAccessContext();
    const input = parseOrThrow(leaveDocumentSchema, formDataToObject(formData));
    const file = formData.get("file");
    if (!(file instanceof File) || file.size === 0) {
      return fail("VALIDATION_ERROR", "Choose a file to upload.", {
        file: ["Choose a file to upload."],
      });
    }
    const supabase = await getServerSupabase();

    const [{ data: employee }, { data: category }] = await Promise.all([
      supabase
        .from("employees")
        .select("id, company_id")
        .eq("id", input.employee_id)
        .maybeSingle(),
      supabase
        .from("document_categories")
        .select("id, key")
        .eq("key", "leave_document")
        .maybeSingle(),
    ]);
    if (!employee) return fail("NOT_FOUND", "Employee not found.");
    if (!category) {
      return fail(
        "NOT_CONFIGURED",
        "The leave supporting document category is missing. Contact your administrator.",
      );
    }

    const documentId = crypto.randomUUID();
    const { error: insertError } = await supabase.from("documents").insert({
      id: documentId,
      company_id: employee.company_id,
      employee_id: employee.id,
      category_id: category.id,
      title: input.title,
      created_by: ctx.userId,
    });
    if (insertError) {
      if (insertError.code === "42501") {
        return fail(
          "DOCUMENT_ACCESS_DENIED",
          "You are not allowed to upload supporting documents for this employee.",
        );
      }
      return fail("INTERNAL_ERROR", "Could not create the document.");
    }

    try {
      await storeDocumentVersion({ documentId, file });
    } catch (err) {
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
      newValues: { title: input.title, category: category.key, via: "leave_request" },
    });

    revalidatePath("/my/documents");
    return ok({ documentId });
  } catch (err) {
    return toActionResult(err);
  }
}
