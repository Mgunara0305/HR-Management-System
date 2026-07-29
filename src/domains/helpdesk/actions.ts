"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";

import { getServerSupabase } from "@/lib/database/server";
import {
  getAccessContext,
  requirePermissionInCompany,
  type AccessContext,
} from "@/lib/permissions";
import { PERMISSIONS } from "@/lib/permissions/keys";
import { writeAudit } from "@/lib/audit";
import { fail, ok, toActionResult, type ActionResult } from "@/lib/errors";
import { formDataToObject, parseOrThrow, uuidSchema } from "@/lib/validation";
import { MESSAGE_MIN, RESOLUTION_MIN } from "@/domains/helpdesk/format";

/**
 * HR helpdesk server actions.
 *
 * Two things shape this module.
 *
 * A ticket is often personal — a pay query, a question about sick leave, a
 * complaint about a manager. Row level security lets the raiser, the assignee
 * and `helpdesk.handle` holders reach it, and nobody else; in particular not
 * the raiser's manager. Nothing here reads or writes a ticket through anything
 * other than the signed-in user's client, so that boundary is the database's
 * to enforce and this module cannot widen it.
 *
 * The audit entries record that something happened to a ticket, never what the
 * ticket says. Subjects, details, replies and internal notes stay in the
 * helpdesk tables, which are themselves restricted.
 */

/** SQL raises carry user-safe messages; surface them faithfully. */
function sqlFail(error: { code?: string; message?: string } | null): ActionResult<never> {
  if (error?.code === "42501") {
    return fail("FORBIDDEN", error.message?.replace(/^.*?: /, "") ?? "Not permitted.");
  }
  if (error?.code === "23505") {
    return fail("CONFLICT", "That record already exists.");
  }
  return fail(
    "VALIDATION_ERROR",
    error?.message?.replace(/^.*?: /, "") ?? "The request could not be processed.",
  );
}

function revalidateTicket(ticketId: string): void {
  revalidatePath("/helpdesk");
  revalidatePath(`/helpdesk/${ticketId}`);
  revalidatePath("/my/requests");
}

/** The ticket, as far as the caller is allowed to see it. */
async function loadTicket(ticketId: string) {
  const supabase = await getServerSupabase();
  const { data } = await supabase
    .from("helpdesk_tickets")
    .select(
      "id, company_id, reference, status, priority, resolution, raised_by_employee_id, assigned_to_employee_id",
    )
    .eq("id", ticketId)
    .maybeSingle();
  return data;
}

/** Mirror the update policy on `helpdesk_tickets` for a handler. */
async function requireHandler(companyId: string): Promise<AccessContext> {
  return requirePermissionInCompany(PERMISSIONS.HELPDESK_HANDLE, companyId);
}

/** The caller's own employee record, or null when no record is linked. */
async function currentEmployee() {
  const supabase = await getServerSupabase();
  const { data: employeeId } = await supabase.rpc("current_employee_id");
  if (!employeeId) return null;
  const { data } = await supabase
    .from("employees")
    .select("id, company_id")
    .eq("id", employeeId)
    .maybeSingle();
  return data;
}

// ---------------------------------------------------------------------------
// Configuration — categories and service levels
// ---------------------------------------------------------------------------

const categorySchema = z.object({
  category_id: z
    .string()
    .trim()
    .transform((value) => (value === "" ? null : value))
    .nullable()
    .optional(),
  company_id: uuidSchema,
  code: z
    .string()
    .trim()
    .min(2, "Give the category a short code.")
    .max(30)
    .toUpperCase(),
  name: z.string().trim().min(2, "Give the category a name.").max(120),
  description: z
    .string()
    .trim()
    .max(500)
    .transform((value) => (value === "" ? null : value))
    .optional(),
  default_priority: z.enum(["low", "normal", "high", "urgent"]),
  assigned_team: z
    .string()
    .trim()
    .max(120)
    .transform((value) => (value === "" ? null : value))
    .optional(),
  is_confidential: z
    .string()
    .optional()
    .transform((value) => value === "on" || value === "true"),
  is_archived: z
    .string()
    .optional()
    .transform((value) => value === "on" || value === "true"),
});

/**
 * Create or amend a helpdesk category. What "urgent" means to an organisation
 * is its decision, so this is configuration rather than a fixed list in code.
 */
export async function saveHelpdeskCategoryAction(
  _prev: ActionResult | undefined,
  formData: FormData,
): Promise<ActionResult> {
  try {
    const input = parseOrThrow(categorySchema, formDataToObject(formData));
    if (input.category_id) parseOrThrow(uuidSchema, input.category_id);
    await requirePermissionInCompany(PERMISSIONS.HELPDESK_ADMIN, input.company_id);
    const supabase = await getServerSupabase();

    const values = {
      company_id: input.company_id,
      code: input.code,
      name: input.name,
      description: input.description ?? null,
      default_priority: input.default_priority,
      assigned_team: input.assigned_team ?? null,
      is_confidential: input.is_confidential,
      is_archived: input.is_archived,
    };

    const categoryId = input.category_id ?? crypto.randomUUID();
    const { error } = input.category_id
      ? await supabase
          .from("helpdesk_categories")
          .update(values)
          .eq("id", input.category_id)
      : await supabase
          .from("helpdesk_categories")
          .insert({ id: categoryId, ...values });
    if (error) {
      if (error.code === "23505") {
        return fail("CONFLICT", "That code is already used by another category.");
      }
      return sqlFail(error);
    }

    await writeAudit({
      action: input.category_id
        ? "helpdesk.category_updated"
        : "helpdesk.category_created",
      entityType: "helpdesk_categories",
      entityId: categoryId,
      companyId: input.company_id,
      newValues: {
        code: input.code,
        default_priority: input.default_priority,
        is_confidential: input.is_confidential,
        is_archived: input.is_archived,
      },
    });
    revalidatePath("/helpdesk");
    revalidatePath("/my/requests");
    return ok(undefined);
  } catch (err) {
    return toActionResult(err);
  }
}

const slaSchema = z.object({
  company_id: uuidSchema,
  category_id: z
    .string()
    .trim()
    .transform((value) => (value === "" ? null : value))
    .nullable()
    .optional(),
  priority: z.enum(["low", "normal", "high", "urgent"]),
  respond_within_hours: z.preprocess(
    (value) => (value === "" || value === undefined ? undefined : Number(value)),
    z
      .number({ message: "Give the response target in hours." })
      .positive("A response target must be more than zero hours.")
      .max(8760),
  ),
  resolve_within_hours: z.preprocess(
    (value) => (value === "" || value === undefined ? undefined : Number(value)),
    z
      .number({ message: "Give the resolution target in hours." })
      .positive("A resolution target must be more than zero hours.")
      .max(8760),
  ),
  effective_from: z.iso.date({ message: "Enter a valid effective date" }),
});

/**
 * Set a service level target.
 *
 * Targets are effective-dated and each ticket is stamped with the target in
 * force when it was opened, so changing this cannot make a ticket that missed
 * its target look compliant afterwards.
 */
export async function saveSlaTargetAction(
  _prev: ActionResult | undefined,
  formData: FormData,
): Promise<ActionResult> {
  try {
    const input = parseOrThrow(slaSchema, formDataToObject(formData));
    if (input.category_id) parseOrThrow(uuidSchema, input.category_id);
    await requirePermissionInCompany(PERMISSIONS.HELPDESK_ADMIN, input.company_id);

    if (input.resolve_within_hours < input.respond_within_hours) {
      return fail(
        "VALIDATION_ERROR",
        "The resolution target cannot be shorter than the response target.",
        {
          resolve_within_hours: [
            "The resolution target cannot be shorter than the response target.",
          ],
        },
      );
    }

    const supabase = await getServerSupabase();
    const { error } = await supabase.from("helpdesk_sla_targets").insert({
      company_id: input.company_id,
      category_id: input.category_id ?? null,
      priority: input.priority,
      respond_within_hours: input.respond_within_hours,
      resolve_within_hours: input.resolve_within_hours,
      effective_from: input.effective_from,
    });
    if (error) {
      if (error.code === "23505") {
        return fail(
          "CONFLICT",
          "A target already exists for that priority and date. Use a later effective date.",
        );
      }
      return sqlFail(error);
    }

    await writeAudit({
      action: "helpdesk.sla_target_set",
      entityType: "helpdesk_sla_targets",
      companyId: input.company_id,
      newValues: {
        priority: input.priority,
        category_id: input.category_id ?? null,
        respond_within_hours: input.respond_within_hours,
        resolve_within_hours: input.resolve_within_hours,
        effective_from: input.effective_from,
      },
    });
    revalidatePath("/helpdesk");
    return ok(undefined);
  } catch (err) {
    return toActionResult(err);
  }
}

// ---------------------------------------------------------------------------
// Raising a ticket
// ---------------------------------------------------------------------------

const raiseSchema = z.object({
  category_id: z
    .string()
    .trim()
    .transform((value) => (value === "" ? null : value))
    .nullable()
    .optional(),
  subject: z
    .string()
    .trim()
    .min(5, "Say in a line what this is about.")
    .max(200, "Keep the subject to 200 characters; use the detail box below."),
  detail: z
    .string()
    .trim()
    .min(10, "Give enough detail for somebody to act on it.")
    .max(8000),
  priority: z.enum(["low", "normal", "high", "urgent"]),
  /** Set only when HR raises a ticket for somebody else, e.g. from a call. */
  for_employee_id: z
    .string()
    .trim()
    .transform((value) => (value === "" ? null : value))
    .nullable()
    .optional(),
});

/**
 * Raise a ticket.
 *
 * The raiser is read from the database, never from the form, so it cannot be
 * forged. HR may raise one on somebody else's behalf, which needs the handling
 * permission and is recorded as such on the ticket.
 */
export async function raiseTicketAction(
  _prev: ActionResult<{ ticketId: string }> | undefined,
  formData: FormData,
): Promise<ActionResult<{ ticketId: string }>> {
  try {
    const ctx = await getAccessContext();
    const input = parseOrThrow(raiseSchema, formDataToObject(formData));
    if (input.category_id) parseOrThrow(uuidSchema, input.category_id);
    if (input.for_employee_id) parseOrThrow(uuidSchema, input.for_employee_id);

    const supabase = await getServerSupabase();
    const onBehalf = Boolean(input.for_employee_id);

    let raiserId: string;
    let companyId: string;

    if (onBehalf) {
      const { data: subject } = await supabase
        .from("employees")
        .select("id, company_id")
        .eq("id", input.for_employee_id!)
        .maybeSingle();
      if (!subject) {
        return fail("NOT_FOUND", "That employee record is not visible to you.");
      }
      await requireHandler(subject.company_id);
      raiserId = subject.id;
      companyId = subject.company_id;
    } else {
      const employee = await currentEmployee();
      if (!employee) {
        return fail(
          "NOT_FOUND",
          "No employee record is linked to your account, so a ticket cannot be raised in your name. Contact HR.",
        );
      }
      await requirePermissionInCompany(
        PERMISSIONS.HELPDESK_RAISE,
        employee.company_id,
      );
      raiserId = employee.id;
      companyId = employee.company_id;
    }

    // A quotable reference. The sequence is atomic in the database; if it is
    // unavailable the ticket is still recorded, because losing a reference
    // must not lose the request.
    const { data: allocated } = await supabase.rpc("allocate_number", {
      p_company_id: companyId,
      p_entity: "helpdesk_ticket",
    });
    const reference = allocated ? `HD-${new Date().getFullYear()}-${allocated}` : null;

    // Confidential categories mark the ticket confidential; the flag travels
    // with the ticket rather than being re-derived wherever it is displayed.
    let isConfidential = false;
    if (input.category_id) {
      const { data: category } = await supabase
        .from("helpdesk_categories")
        .select("is_confidential")
        .eq("id", input.category_id)
        .maybeSingle();
      isConfidential = category?.is_confidential ?? false;
    }

    const ticketId = crypto.randomUUID();
    const { error } = await supabase.from("helpdesk_tickets").insert({
      id: ticketId,
      company_id: companyId,
      reference,
      category_id: input.category_id ?? null,
      raised_by_employee_id: raiserId,
      raised_on_behalf: onBehalf,
      subject: input.subject,
      detail: input.detail,
      priority: input.priority,
      is_confidential: isConfidential,
      status: "open",
      created_by: ctx.userId,
    });
    if (error) return sqlFail(error);

    // The subject and detail stay on the ticket; the audit entry records only
    // that one was raised, with what urgency, and by which route.
    await writeAudit({
      action: "helpdesk.ticket_raised",
      entityType: "helpdesk_tickets",
      entityId: ticketId,
      companyId,
      newValues: {
        reference,
        priority: input.priority,
        category_id: input.category_id ?? null,
        raised_on_behalf: onBehalf,
      },
    });
    revalidateTicket(ticketId);
    return ok({ ticketId });
  } catch (err) {
    return toActionResult(err);
  }
}

// ---------------------------------------------------------------------------
// Handling
// ---------------------------------------------------------------------------

const assignSchema = z.object({
  ticket_id: uuidSchema,
  assigned_to_employee_id: uuidSchema,
});

/** Assign the ticket. The assignee can read it whatever else they hold. */
export async function assignTicketAction(
  _prev: ActionResult | undefined,
  formData: FormData,
): Promise<ActionResult> {
  try {
    const input = parseOrThrow(assignSchema, formDataToObject(formData));
    const ticket = await loadTicket(input.ticket_id);
    if (!ticket) return fail("NOT_FOUND", "Ticket not found.");
    const ctx = await requireHandler(ticket.company_id);

    const supabase = await getServerSupabase();
    const { error } = await supabase
      .from("helpdesk_tickets")
      .update({
        assigned_to_employee_id: input.assigned_to_employee_id,
        updated_by: ctx.userId,
      })
      .eq("id", input.ticket_id);
    if (error) return sqlFail(error);

    await writeAudit({
      action: "helpdesk.ticket_assigned",
      entityType: "helpdesk_tickets",
      entityId: input.ticket_id,
      companyId: ticket.company_id,
      previousValues: { assigned_to_employee_id: ticket.assigned_to_employee_id },
      newValues: { assigned_to_employee_id: input.assigned_to_employee_id },
    });
    revalidateTicket(input.ticket_id);
    return ok(undefined);
  } catch (err) {
    return toActionResult(err);
  }
}

const messageSchema = z.object({
  ticket_id: uuidSchema,
  body: z
    .string()
    .trim()
    .min(MESSAGE_MIN, "Write something to send.")
    .max(8000),
});

/**
 * Reply to the employee.
 *
 * The employee reads this. The first one stamps `first_response_at` and moves
 * an open ticket to acknowledged — both done by a database trigger, so the
 * response clock cannot be set by the application.
 */
export async function replyToEmployeeAction(
  _prev: ActionResult | undefined,
  formData: FormData,
): Promise<ActionResult> {
  try {
    const input = parseOrThrow(messageSchema, formDataToObject(formData));
    const ticket = await loadTicket(input.ticket_id);
    if (!ticket) return fail("NOT_FOUND", "Ticket not found.");
    const ctx = await requireHandler(ticket.company_id);

    const supabase = await getServerSupabase();
    const { error } = await supabase.from("helpdesk_messages").insert({
      ticket_id: input.ticket_id,
      direction: "to_employee",
      body: input.body,
      author_user_id: ctx.userId,
    });
    if (error) return sqlFail(error);

    await writeAudit({
      action: "helpdesk.replied_to_employee",
      entityType: "helpdesk_messages",
      entityId: input.ticket_id,
      companyId: ticket.company_id,
      newValues: { reference: ticket.reference, direction: "to_employee" },
    });
    revalidateTicket(input.ticket_id);
    return ok(undefined);
  } catch (err) {
    return toActionResult(err);
  }
}

/**
 * Add an internal note.
 *
 * The employee cannot read this — the select policy on `helpdesk_messages`
 * excludes internal notes from the raiser. That is enforced in the database;
 * this action simply records which kind of message is being written.
 */
export async function addInternalNoteAction(
  _prev: ActionResult | undefined,
  formData: FormData,
): Promise<ActionResult> {
  try {
    const input = parseOrThrow(messageSchema, formDataToObject(formData));
    const ticket = await loadTicket(input.ticket_id);
    if (!ticket) return fail("NOT_FOUND", "Ticket not found.");
    const ctx = await requireHandler(ticket.company_id);

    const supabase = await getServerSupabase();
    const { error } = await supabase.from("helpdesk_messages").insert({
      ticket_id: input.ticket_id,
      direction: "internal",
      body: input.body,
      author_user_id: ctx.userId,
    });
    if (error) return sqlFail(error);

    await writeAudit({
      action: "helpdesk.internal_note_added",
      entityType: "helpdesk_messages",
      entityId: input.ticket_id,
      companyId: ticket.company_id,
      newValues: { reference: ticket.reference, direction: "internal" },
    });
    revalidateTicket(input.ticket_id);
    return ok(undefined);
  } catch (err) {
    return toActionResult(err);
  }
}

/**
 * The employee adds to their own ticket.
 *
 * The insert policy only accepts `from_employee` from the person who raised
 * the ticket, so this cannot be used to write a reply or a note.
 */
export async function addEmployeeMessageAction(
  _prev: ActionResult | undefined,
  formData: FormData,
): Promise<ActionResult> {
  try {
    const ctx = await getAccessContext();
    const input = parseOrThrow(messageSchema, formDataToObject(formData));
    const ticket = await loadTicket(input.ticket_id);
    if (!ticket) return fail("NOT_FOUND", "Ticket not found.");
    await requirePermissionInCompany(PERMISSIONS.HELPDESK_RAISE, ticket.company_id);

    const supabase = await getServerSupabase();
    const { error } = await supabase.from("helpdesk_messages").insert({
      ticket_id: input.ticket_id,
      direction: "from_employee",
      body: input.body,
      author_user_id: ctx.userId,
    });
    if (error) return sqlFail(error);

    // A ticket waiting on the employee is waiting no longer.
    if (ticket.status === "waiting_on_employee") {
      await supabase
        .from("helpdesk_tickets")
        .update({ status: "in_progress", updated_by: ctx.userId })
        .eq("id", input.ticket_id);
    }

    await writeAudit({
      action: "helpdesk.employee_replied",
      entityType: "helpdesk_messages",
      entityId: input.ticket_id,
      companyId: ticket.company_id,
      newValues: { reference: ticket.reference, direction: "from_employee" },
    });
    revalidateTicket(input.ticket_id);
    return ok(undefined);
  } catch (err) {
    return toActionResult(err);
  }
}

/**
 * Move a live ticket between working statuses.
 *
 * Resolving and closing are not reachable here: the database refuses either
 * without a resolution note, so they go through `resolveTicketAction`.
 */
export async function changeTicketStatusAction(
  ticketId: string,
  status: "acknowledged" | "in_progress" | "waiting_on_employee" | "cancelled",
): Promise<ActionResult> {
  try {
    parseOrThrow(uuidSchema, ticketId);
    parseOrThrow(
      z.enum(["acknowledged", "in_progress", "waiting_on_employee", "cancelled"]),
      status,
    );
    const ticket = await loadTicket(ticketId);
    if (!ticket) return fail("NOT_FOUND", "Ticket not found.");
    const ctx = await requireHandler(ticket.company_id);

    const supabase = await getServerSupabase();
    const { error } = await supabase
      .from("helpdesk_tickets")
      .update({ status, updated_by: ctx.userId })
      .eq("id", ticketId);
    if (error) return sqlFail(error);

    await writeAudit({
      action: "helpdesk.status_changed",
      entityType: "helpdesk_tickets",
      entityId: ticketId,
      companyId: ticket.company_id,
      previousValues: { status: ticket.status },
      newValues: { status },
    });
    revalidateTicket(ticketId);
    return ok(undefined);
  } catch (err) {
    return toActionResult(err);
  }
}

const resolveSchema = z.object({
  ticket_id: uuidSchema,
  resolution: z
    .string()
    .trim()
    .min(RESOLUTION_MIN, "Say what was actually done. The employee is told this.")
    .max(4000),
  /** Tick to close in the same step rather than leaving it resolved. */
  close: z
    .string()
    .optional()
    .transform((value) => value === "on" || value === "true"),
  /** Tick to send the resolution to the employee as a reply as well. */
  send_to_employee: z
    .string()
    .optional()
    .transform((value) => value === "on" || value === "true"),
});

/**
 * Resolve the ticket.
 *
 * The database refuses to resolve one without a note saying what was done, and
 * refuses it in the trigger rather than trusting the caller. The note is asked
 * for here so the refusal is rare, but if it happens the database's wording is
 * what the user is shown.
 */
export async function resolveTicketAction(
  _prev: ActionResult | undefined,
  formData: FormData,
): Promise<ActionResult> {
  try {
    const input = parseOrThrow(resolveSchema, formDataToObject(formData));
    const ticket = await loadTicket(input.ticket_id);
    if (!ticket) return fail("NOT_FOUND", "Ticket not found.");
    const ctx = await requireHandler(ticket.company_id);

    const supabase = await getServerSupabase();

    if (input.send_to_employee) {
      const { error: messageError } = await supabase
        .from("helpdesk_messages")
        .insert({
          ticket_id: input.ticket_id,
          direction: "to_employee",
          body: input.resolution,
          author_user_id: ctx.userId,
        });
      if (messageError) return sqlFail(messageError);
    }

    const { error } = await supabase
      .from("helpdesk_tickets")
      .update({
        status: input.close ? "closed" : "resolved",
        resolution: input.resolution,
        updated_by: ctx.userId,
      })
      .eq("id", input.ticket_id);
    if (error) return sqlFail(error);

    // The resolution text stays on the ticket, where the employee reads it.
    await writeAudit({
      action: input.close ? "helpdesk.ticket_closed" : "helpdesk.ticket_resolved",
      entityType: "helpdesk_tickets",
      entityId: input.ticket_id,
      companyId: ticket.company_id,
      previousValues: { status: ticket.status },
      newValues: { status: input.close ? "closed" : "resolved" },
    });
    revalidateTicket(input.ticket_id);
    return ok(undefined);
  } catch (err) {
    return toActionResult(err);
  }
}

/** Close a ticket that has already been resolved. */
export async function closeTicketAction(ticketId: string): Promise<ActionResult> {
  try {
    parseOrThrow(uuidSchema, ticketId);
    const ticket = await loadTicket(ticketId);
    if (!ticket) return fail("NOT_FOUND", "Ticket not found.");
    const ctx = await requireHandler(ticket.company_id);

    const supabase = await getServerSupabase();
    const { error } = await supabase
      .from("helpdesk_tickets")
      .update({ status: "closed", updated_by: ctx.userId })
      .eq("id", ticketId);
    if (error) return sqlFail(error);

    await writeAudit({
      action: "helpdesk.ticket_closed",
      entityType: "helpdesk_tickets",
      entityId: ticketId,
      companyId: ticket.company_id,
      previousValues: { status: ticket.status },
      newValues: { status: "closed" },
    });
    revalidateTicket(ticketId);
    return ok(undefined);
  } catch (err) {
    return toActionResult(err);
  }
}

// ---------------------------------------------------------------------------
// Satisfaction
// ---------------------------------------------------------------------------

/**
 * Record how the employee found the answer.
 *
 * `rate_helpdesk_ticket` refuses a rating from anybody but the person who
 * raised the ticket, and refuses one before the ticket is resolved. Both
 * refusals are surfaced in the database's own words.
 */
export async function rateTicketAction(
  ticketId: string,
  rating: number,
  comment?: string,
): Promise<ActionResult<{ rating: number }>> {
  try {
    await getAccessContext();
    parseOrThrow(uuidSchema, ticketId);
    parseOrThrow(
      z.number().int().min(1, "A rating must be between 1 and 5").max(5),
      rating,
    );
    const trimmed = comment?.trim();

    const supabase = await getServerSupabase();
    const { data, error } = await supabase.rpc("rate_helpdesk_ticket", {
      p_ticket: ticketId,
      p_rating: rating,
      p_comment: trimmed ? trimmed : undefined,
    });
    if (error) return sqlFail(error);

    // The rating is a number; the comment is the employee's own words and
    // stays on the ticket.
    await writeAudit({
      action: "helpdesk.ticket_rated",
      entityType: "helpdesk_tickets",
      entityId: ticketId,
      newValues: { rating },
    });
    revalidateTicket(ticketId);
    return ok({ rating: (data as number | null) ?? rating });
  } catch (err) {
    return toActionResult(err);
  }
}
