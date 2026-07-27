"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";

import { getServerSupabase } from "@/lib/database/server";
import { getAccessContext, requirePermissionInCompany } from "@/lib/permissions";
import { PERMISSIONS } from "@/lib/permissions/keys";
import { writeAudit } from "@/lib/audit";
import { fail, ok, toActionResult, type ActionResult } from "@/lib/errors";
import { formDataToObject, parseOrThrow, uuidSchema } from "@/lib/validation";
import type { Json } from "@/lib/database/types";

const REQUEST_TYPES = [
  "personal_correction",
  "contact_change",
  "emergency_contact_change",
  "address_change",
  "department_transfer",
  "branch_transfer",
  "company_transfer",
  "position_change",
  "manager_change",
  "status_change",
  "contract_renewal",
] as const;

const submitSchema = z.object({
  employee_id: uuidSchema,
  request_type: z.enum(REQUEST_TYPES),
  reason: z.string().trim().min(3, "Give a short reason").max(500),
  effective_date: z.iso.date({ message: "Enter a valid date" }),
  // JSON payload of the requested field values (built by the form component)
  requested_values: z.string().min(2),
});

/**
 * Submit a change request. RLS restricts who may raise one (self, manager,
 * or HR); sensitive fields always travel through this workflow.
 */
export async function submitChangeRequestAction(
  _prev: ActionResult | undefined,
  formData: FormData,
): Promise<ActionResult> {
  try {
    const ctx = await getAccessContext();
    const input = parseOrThrow(submitSchema, formDataToObject(formData));

    let requested: Json;
    try {
      requested = JSON.parse(input.requested_values) as Json;
    } catch {
      return fail("VALIDATION_ERROR", "The requested changes are malformed.");
    }
    if (
      typeof requested !== "object" ||
      requested === null ||
      Array.isArray(requested) ||
      Object.keys(requested).length === 0
    ) {
      return fail("VALIDATION_ERROR", "No changes were provided.");
    }

    const supabase = await getServerSupabase();
    const { data: employee } = await supabase
      .from("employees")
      .select("id, company_id, first_name, surname, title, phone, alt_phone, personal_email, marital_status, employment_status")
      .eq("id", input.employee_id)
      .single();
    if (!employee) return fail("NOT_FOUND", "Employee not found.");

    // Snapshot only the fields being changed.
    const current: Record<string, Json> = {};
    for (const key of Object.keys(requested)) {
      const value = (employee as Record<string, Json | undefined>)[key];
      current[key] = value ?? null;
    }

    const { data: request, error } = await supabase
      .from("employee_change_requests")
      .insert({
        employee_id: input.employee_id,
        company_id: employee.company_id,
        request_type: input.request_type,
        current_values: current,
        requested_values: requested,
        reason: input.reason,
        effective_date: input.effective_date,
        requested_by: ctx.userId,
      })
      .select("id")
      .single();
    if (error) {
      if (error.code === "42501")
        return fail("FORBIDDEN", "You may not raise a change request for this employee.");
      return fail("INTERNAL_ERROR", "Could not submit the request.");
    }

    await writeAudit({
      action: "employee.change_requested",
      entityType: "employee_change_requests",
      entityId: request.id,
      companyId: employee.company_id,
      newValues: { request_type: input.request_type },
    });

    revalidatePath("/employees/change-requests");
    revalidatePath("/my/profile");
    return ok(undefined);
  } catch (err) {
    return toActionResult(err);
  }
}

/** Approve and apply, or reject, a pending request. */
export async function decideChangeRequestAction(
  requestId: string,
  decision: "approve" | "reject",
  note?: string,
): Promise<ActionResult> {
  try {
    parseOrThrow(uuidSchema, requestId);
    const supabase = await getServerSupabase();

    const { data: request } = await supabase
      .from("employee_change_requests")
      .select("id, company_id, employee_id, status, request_type, requested_by")
      .eq("id", requestId)
      .single();
    if (!request) return fail("NOT_FOUND", "Change request not found.");
    const ctx = await requirePermissionInCompany(
      PERMISSIONS.EMPLOYEES_APPROVE_CHANGES,
      request.company_id,
    );
    if (request.status !== "pending") {
      return fail("CONFLICT", `This request is already ${request.status}.`);
    }

    if (decision === "reject") {
      const { error } = await supabase
        .from("employee_change_requests")
        .update({
          status: "rejected",
          decided_by: ctx.userId,
          decided_at: new Date().toISOString(),
          decision_note: note ?? null,
        })
        .eq("id", requestId)
        .eq("status", "pending");
      if (error) return fail("INTERNAL_ERROR", "Could not reject the request.");
    } else {
      const { error } = await supabase.rpc("apply_change_request", {
        p_request_id: requestId,
        p_decision_note: note ?? undefined,
      });
      if (error) {
        return fail(
          "VALIDATION_ERROR",
          "The change could not be applied. It may conflict with the employee's current state.",
        );
      }
    }

    await writeAudit({
      action: decision === "approve" ? "employee.change_applied" : "employee.change_rejected",
      entityType: "employee_change_requests",
      entityId: requestId,
      companyId: request.company_id,
      reason: note ?? null,
    });

    // Notify the requester and the employee (when linked to a user).
    const { data: employee } = await supabase
      .from("employees")
      .select("profile_id, first_name, surname")
      .eq("id", request.employee_id)
      .single();
    const title =
      decision === "approve" ? "Change request approved" : "Change request rejected";
    const body = `${request.request_type.replaceAll("_", " ")} for ${employee?.first_name ?? ""} ${employee?.surname ?? ""}`.trim();
    const recipients = new Set<string>([request.requested_by]);
    if (employee?.profile_id) recipients.add(employee.profile_id);
    for (const userId of recipients) {
      await supabase.rpc("notify_user_rpc", {
        p_user_id: userId,
        p_type: `employee.change.${decision}`,
        p_title: title,
        p_body: body,
        p_action_path: "/my/profile",
        p_logical_key: `change:${requestId}:${decision}`,
      });
    }

    revalidatePath("/employees/change-requests");
    revalidatePath(`/employees/${request.employee_id}`);
    return ok(undefined);
  } catch (err) {
    return toActionResult(err);
  }
}

/** Requester cancels their own pending request. */
export async function cancelChangeRequestAction(
  requestId: string,
): Promise<ActionResult> {
  try {
    parseOrThrow(uuidSchema, requestId);
    const ctx = await getAccessContext();
    const supabase = await getServerSupabase();
    const { error } = await supabase
      .from("employee_change_requests")
      .update({ status: "cancelled" })
      .eq("id", requestId)
      .eq("requested_by", ctx.userId)
      .eq("status", "pending");
    if (error) return fail("INTERNAL_ERROR", "Could not cancel the request.");
    revalidatePath("/my/profile");
    revalidatePath("/employees/change-requests");
    return ok(undefined);
  } catch (err) {
    return toActionResult(err);
  }
}
