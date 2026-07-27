"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";

import { getServerSupabase } from "@/lib/database/server";
import { getAccessContext, requirePermissionInCompany } from "@/lib/permissions";
import { PERMISSIONS } from "@/lib/permissions/keys";
import { writeAudit } from "@/lib/audit";
import { fail, ok, toActionResult, type ActionResult } from "@/lib/errors";
import { formDataToObject, parseOrThrow, uuidSchema } from "@/lib/validation";

const noteSchema = z.object({
  employee_id: uuidSchema,
  note: z
    .string()
    .trim()
    .min(1, "Write the note before saving")
    .max(4000, "Notes are limited to 4000 characters"),
  is_confidential: z.preprocess((v) => v === "on", z.boolean()),
});

/** Add an HR note. The note text itself is never written to the audit log. */
export async function addEmployeeNoteAction(
  _prev: ActionResult | undefined,
  formData: FormData,
): Promise<ActionResult> {
  try {
    const input = parseOrThrow(noteSchema, formDataToObject(formData));
    const supabase = await getServerSupabase();
    const { data: employee } = await supabase
      .from("employees")
      .select("id, company_id")
      .eq("id", input.employee_id)
      .maybeSingle();
    if (!employee) return fail("NOT_FOUND", "Employee not found.");
    const ctx = await requirePermissionInCompany(
      PERMISSIONS.EMPLOYEES_MANAGE,
      employee.company_id,
    );

    const { data: created, error } = await supabase
      .from("employee_notes")
      .insert({
        employee_id: input.employee_id,
        company_id: employee.company_id,
        author_id: ctx.userId,
        note: input.note,
        is_confidential: input.is_confidential,
      })
      .select("id")
      .single();
    if (error || !created) return fail("INTERNAL_ERROR", "Could not save the note.");

    // Audited without the note text.
    await writeAudit({
      action: "employee.note_added",
      entityType: "employee_notes",
      entityId: created.id,
      companyId: employee.company_id,
      newValues: { is_confidential: input.is_confidential },
    });

    revalidatePath(`/employees/${input.employee_id}/notes`);
    return ok(undefined);
  } catch (err) {
    return toActionResult(err);
  }
}

/** Authors may archive their own notes (RLS enforces authorship too). */
export async function archiveEmployeeNoteAction(
  noteId: string,
  employeeId: string,
): Promise<ActionResult> {
  try {
    parseOrThrow(uuidSchema, noteId);
    parseOrThrow(uuidSchema, employeeId);
    const ctx = await getAccessContext();
    const supabase = await getServerSupabase();

    const { data: note } = await supabase
      .from("employee_notes")
      .select("id, author_id, company_id, is_archived")
      .eq("id", noteId)
      .eq("employee_id", employeeId)
      .maybeSingle();
    if (!note) return fail("NOT_FOUND", "Note not found.");
    if (note.author_id !== ctx.userId) {
      return fail("FORBIDDEN", "Only the author can archive a note.");
    }
    if (note.is_archived) return fail("CONFLICT", "The note is already archived.");

    const { error } = await supabase
      .from("employee_notes")
      .update({ is_archived: true })
      .eq("id", noteId)
      .eq("author_id", ctx.userId);
    if (error) return fail("INTERNAL_ERROR", "Could not archive the note.");

    await writeAudit({
      action: "employee.note_archived",
      entityType: "employee_notes",
      entityId: noteId,
      companyId: note.company_id,
    });

    revalidatePath(`/employees/${employeeId}/notes`);
    return ok(undefined);
  } catch (err) {
    return toActionResult(err);
  }
}
