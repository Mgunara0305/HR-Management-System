"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";

import { getServerSupabase } from "@/lib/database/server";
import { getAccessContext, type AccessContext } from "@/lib/permissions";
import { PERMISSIONS } from "@/lib/permissions/keys";
import { writeAudit } from "@/lib/audit";
import { AppError, fail, ok, toActionResult, type ActionResult } from "@/lib/errors";
import { formDataToObject, parseOrThrow, uuidSchema } from "@/lib/validation";
import {
  getAnonymousReportingSupabase,
  getWhistleblowingSupabase,
} from "@/domains/whistleblowing/database";
import type {
  AnonymousReportView,
  AnonymousSubmissionReceipt,
} from "@/domains/whistleblowing/format";

/**
 * Whistleblowing server actions.
 *
 * Two of them are deliberately unlike everything else in this application:
 * `submitAnonymousReportAction` and `openAnonymousReportAction` never resolve
 * who is calling them, never write an audit entry naming a user, and never
 * revalidate anything that could pair a person with a report. An anonymous
 * report has no reporter column populated and no `created_by`; the only way
 * back to it is a reference plus a code whose bcrypt hash alone is stored.
 * Adding identity anywhere in those two paths would quietly undo that, so it
 * is not done.
 *
 * Everything a handler does is permission-checked and audited as normal.
 */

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

/**
 * Mirror the RLS policy on `whistleblowing_reports`: the permission held
 * globally for a group-level report, or in the company for a company report.
 */
async function requireReportHandler(
  companyId: string | null,
): Promise<AccessContext> {
  const ctx = await getAccessContext();
  if (companyId === null) {
    if (!ctx.permissions.has(PERMISSIONS.WHISTLEBLOWING_HANDLE)) {
      throw new AppError(
        "FORBIDDEN",
        "You do not have permission to handle whistleblowing reports.",
      );
    }
    return ctx;
  }
  const supabase = await getServerSupabase();
  const { data: allowed } = await supabase.rpc("user_has_permission_in_company", {
    perm: PERMISSIONS.WHISTLEBLOWING_HANDLE,
    target_company: companyId,
  });
  if (!allowed) {
    throw new AppError(
      "FORBIDDEN",
      "You do not have permission to handle whistleblowing reports for this company.",
    );
  }
  return ctx;
}

function revalidateReport(reportId: string): void {
  revalidatePath("/relations/whistleblowing");
  revalidatePath(`/relations/whistleblowing/${reportId}`);
}

async function loadReport(reportId: string) {
  const supabase = await getWhistleblowingSupabase();
  // access_code_hash is never selected. Nothing in this application reads it.
  const { data } = await supabase
    .from("whistleblowing_reports")
    .select("id, company_id, reference, is_anonymous, status")
    .eq("id", reportId)
    .maybeSingle();
  return data;
}

// ---------------------------------------------------------------------------
// Anonymous route — no identity anywhere in these two functions
// ---------------------------------------------------------------------------

const anonymousSubmitSchema = z.object({
  company_id: uuidSchema,
  category: z.enum([
    "fraud",
    "theft",
    "corruption",
    "safety",
    "environmental",
    "harassment",
    "discrimination",
    "data_protection",
    "malpractice",
    "other",
  ]),
  summary: z
    .string()
    .trim()
    .min(10, "Please describe the concern in at least a sentence.")
    .max(300, "Keep the summary short; use the detail box for the rest."),
  detail: z
    .string()
    .trim()
    .max(8000)
    .transform((value) => (value === "" ? null : value))
    .optional(),
});

/**
 * Lodge an anonymous report and return its reference and one-time access code.
 *
 * The RPC is `security definer` and granted to `anon` as well as
 * `authenticated`, because a concern must be raisable without an account. This
 * action therefore does not read the session, does not check a permission,
 * does not send the caller's token, and writes no audit entry of its own — the
 * function already writes an audit entry that names no user. The returned code
 * is passed straight back to the caller and stored nowhere; only its bcrypt
 * hash exists in the database.
 */
export async function submitAnonymousReportAction(
  _prev: ActionResult<AnonymousSubmissionReceipt> | undefined,
  formData: FormData,
): Promise<ActionResult<AnonymousSubmissionReceipt>> {
  try {
    const input = parseOrThrow(anonymousSubmitSchema, formDataToObject(formData));
    const supabase = getAnonymousReportingSupabase();

    const { data, error } = await supabase.rpc("submit_anonymous_report", {
      p_company: input.company_id,
      p_category: input.category,
      p_summary: input.summary,
      p_detail: input.detail ?? undefined,
      p_channel: "in_app",
    });
    if (error) return sqlFail(error);

    const receipt = data as AnonymousSubmissionReceipt | null;
    if (!receipt?.reference || !receipt.access_code) {
      return fail("INTERNAL_ERROR", "The report could not be recorded. Please try again.");
    }

    // The handlers' list is refreshed; nothing that names the reporter is.
    revalidatePath("/relations/whistleblowing");
    return ok({ reference: receipt.reference, access_code: receipt.access_code });
  } catch (err) {
    return toActionResult(err);
  }
}

const openAnonymousSchema = z.object({
  reference: z.string().trim().min(4, "Enter the reference from your receipt.").max(60),
  code: z.string().trim().min(4, "Enter your access code.").max(120),
});

/**
 * Open an anonymous report with its reference and access code.
 *
 * The RPC returns only messages the reporter is meant to see; internal notes
 * are excluded inside the database. No second query is made here, so there is
 * no way for this path to widen what the reporter can read. It runs on a
 * session-less client and is not audited: recording that a report was opened,
 * by a session that happens to be signed in, would create exactly the
 * correlation the scheme exists to prevent.
 */
export async function openAnonymousReportAction(
  _prev: ActionResult<AnonymousReportView> | undefined,
  formData: FormData,
): Promise<ActionResult<AnonymousReportView>> {
  try {
    const input = parseOrThrow(openAnonymousSchema, formDataToObject(formData));
    const supabase = getAnonymousReportingSupabase();

    const { data, error } = await supabase.rpc("open_anonymous_report", {
      p_reference: input.reference,
      p_code: input.code,
    });
    if (error) {
      // The database answers the same way for a wrong code and an unknown
      // reference, so that references cannot be probed. Keep it that way.
      return fail(
        "NOT_FOUND",
        error.message?.replace(/^.*?: /, "") ??
          "That reference and code do not match a report.",
      );
    }

    const view = data as AnonymousReportView | null;
    if (!view) {
      return fail("NOT_FOUND", "That reference and code do not match a report.");
    }
    return ok({ ...view, messages: view.messages ?? [] });
  } catch (err) {
    return toActionResult(err);
  }
}

// ---------------------------------------------------------------------------
// Named route
// ---------------------------------------------------------------------------

const namedSubmitSchema = z.object({
  category: anonymousSubmitSchema.shape.category,
  summary: anonymousSubmitSchema.shape.summary,
  detail: anonymousSubmitSchema.shape.detail,
  reporter_contact: z
    .string()
    .trim()
    .max(200)
    .transform((value) => (value === "" ? null : value))
    .optional(),
});

/**
 * Lodge a report in your own name.
 *
 * The insert goes through `submit_named_report`, which resolves the reporter
 * from the caller's own employee record rather than from the form, so nobody
 * can lodge a report as somebody else. It is a database function because
 * `whistleblowing_reports_write` admits only `whistleblowing.handle` — right
 * for handling a report, wrong for lodging one — and reaching for a
 * service-role client from application code to work around that is how a
 * security model gets eroded (migration 60).
 */
export async function submitNamedReportAction(
  _prev: ActionResult<{ reference: string }> | undefined,
  formData: FormData,
): Promise<ActionResult<{ reference: string }>> {
  try {
    await getAccessContext();
    const input = parseOrThrow(namedSubmitSchema, formDataToObject(formData));

    const supabase = await getWhistleblowingSupabase();
    const { data, error } = await supabase.rpc("submit_named_report", {
      p_category: input.category,
      p_summary: input.summary,
      p_detail: input.detail ?? undefined,
      p_contact: input.reporter_contact ?? undefined,
      p_channel: "in_app",
    });
    if (error) return sqlFail(error);

    const result = data as { id: string; reference: string };

    // A named report is not anonymous, so an ordinary audit entry is correct.
    // The concern itself stays in the report; only its reference is recorded.
    await writeAudit({
      action: "whistleblowing.report_lodged",
      entityType: "whistleblowing_reports",
      entityId: result.id,
      newValues: { reference: result.reference, category: input.category, anonymous: false },
    });

    revalidatePath("/relations/whistleblowing");
    return ok({ reference: result.reference });
  } catch (err) {
    return toActionResult(err);
  }
}

// ---------------------------------------------------------------------------
// Handling
// ---------------------------------------------------------------------------

const triageSchema = z.object({
  report_id: uuidSchema,
  status: z.enum(["triaged", "under_investigation", "referred", "closed"]),
  triage_note: z
    .string()
    .trim()
    .min(10, "Record why the report is being handled this way.")
    .max(4000),
  retaliation_check_due: z
    .string()
    .trim()
    .transform((value) => (value === "" ? null : value))
    .nullable()
    .optional(),
});

export async function triageReportAction(
  _prev: ActionResult | undefined,
  formData: FormData,
): Promise<ActionResult> {
  try {
    const input = parseOrThrow(triageSchema, formDataToObject(formData));
    if (input.retaliation_check_due) {
      parseOrThrow(z.iso.date(), input.retaliation_check_due);
    }
    const report = await loadReport(input.report_id);
    if (!report) return fail("NOT_FOUND", "Report not found.");
    await requireReportHandler(report.company_id);

    const supabase = await getWhistleblowingSupabase();
    const { error } = await supabase
      .from("whistleblowing_reports")
      .update({
        status: input.status,
        triage_note: input.triage_note,
        retaliation_check_due: input.retaliation_check_due ?? undefined,
      })
      .eq("id", input.report_id);
    if (error) return sqlFail(error);

    await writeAudit({
      action: "whistleblowing.report_triaged",
      entityType: "whistleblowing_reports",
      entityId: input.report_id,
      companyId: report.company_id,
      newValues: { reference: report.reference, status: input.status },
    });
    revalidateReport(input.report_id);
    return ok(undefined);
  } catch (err) {
    return toActionResult(err);
  }
}

const investigatorSchema = z.object({
  report_id: uuidSchema,
  is_external: z
    .string()
    .optional()
    .transform((value) => value === "on" || value === "true"),
  investigator_employee_id: z
    .string()
    .trim()
    .transform((value) => (value === "" ? null : value))
    .nullable()
    .optional(),
  external_firm: z
    .string()
    .trim()
    .max(200)
    .transform((value) => (value === "" ? null : value))
    .optional(),
  terms_of_reference: z
    .string()
    .trim()
    .max(4000)
    .transform((value) => (value === "" ? null : value))
    .optional(),
  started_on: z.iso.date({ message: "Give the date the investigation starts." }),
});

/**
 * Appoint an investigator and open the investigation record. One investigation
 * per report: appointing again updates the existing one rather than creating a
 * second, competing record.
 */
export async function assignInvestigatorAction(
  _prev: ActionResult | undefined,
  formData: FormData,
): Promise<ActionResult> {
  try {
    const input = parseOrThrow(investigatorSchema, formDataToObject(formData));
    if (input.investigator_employee_id) {
      parseOrThrow(uuidSchema, input.investigator_employee_id);
    }
    if (!input.is_external && !input.investigator_employee_id) {
      return fail("VALIDATION_ERROR", "Name the investigator, or mark it external.");
    }
    if (input.is_external && !input.external_firm) {
      return fail("VALIDATION_ERROR", "Name the external firm carrying out the work.");
    }

    const report = await loadReport(input.report_id);
    if (!report) return fail("NOT_FOUND", "Report not found.");
    const ctx = await requireReportHandler(report.company_id);

    const supabase = await getWhistleblowingSupabase();
    const { data: existing } = await supabase
      .from("whistleblowing_investigations")
      .select("id")
      .eq("report_id", input.report_id)
      .order("created_at", { ascending: true })
      .limit(1);

    const values = {
      investigator_employee_id: input.investigator_employee_id ?? null,
      is_external: input.is_external,
      external_firm: input.external_firm ?? null,
      terms_of_reference: input.terms_of_reference ?? null,
      started_on: input.started_on,
    };

    const { error } = existing?.[0]
      ? await supabase
          .from("whistleblowing_investigations")
          .update(values)
          .eq("id", existing[0].id)
      : await supabase
          .from("whistleblowing_investigations")
          .insert({ report_id: input.report_id, ...values, created_by: ctx.userId });
    if (error) return sqlFail(error);

    const { error: reportError } = await supabase
      .from("whistleblowing_reports")
      .update({
        assigned_to_employee_id: input.investigator_employee_id ?? null,
        status:
          report.status === "received" || report.status === "triaged"
            ? "under_investigation"
            : undefined,
      })
      .eq("id", input.report_id);
    if (reportError) return sqlFail(reportError);

    await writeAudit({
      action: "whistleblowing.investigator_assigned",
      entityType: "whistleblowing_reports",
      entityId: input.report_id,
      companyId: report.company_id,
      newValues: { reference: report.reference, external: input.is_external },
    });
    revalidateReport(input.report_id);
    return ok(undefined);
  } catch (err) {
    return toActionResult(err);
  }
}

const messageSchema = z.object({
  report_id: uuidSchema,
  direction: z.enum(["internal", "to_reporter"]),
  body: z.string().trim().min(2, "Write the note or reply.").max(8000),
});

/**
 * Add an internal note, or a reply the reporter can read.
 *
 * Only these two directions are accepted here. `from_reporter` belongs to the
 * reporter, and on an anonymous report the database refuses to record an
 * author on it at all.
 */
export async function addReportMessageAction(
  _prev: ActionResult | undefined,
  formData: FormData,
): Promise<ActionResult> {
  try {
    const input = parseOrThrow(messageSchema, formDataToObject(formData));
    const report = await loadReport(input.report_id);
    if (!report) return fail("NOT_FOUND", "Report not found.");
    const ctx = await requireReportHandler(report.company_id);

    const supabase = await getWhistleblowingSupabase();
    const { error } = await supabase.from("whistleblowing_messages").insert({
      report_id: input.report_id,
      direction: input.direction,
      body: input.body,
      author_user_id: ctx.userId,
    });
    if (error) return sqlFail(error);

    // The body is not audited: an internal note about a live investigation
    // should exist in one place only.
    await writeAudit({
      action:
        input.direction === "internal"
          ? "whistleblowing.note_added"
          : "whistleblowing.reply_sent",
      entityType: "whistleblowing_messages",
      entityId: input.report_id,
      companyId: report.company_id,
      newValues: { reference: report.reference, direction: input.direction },
    });
    revalidateReport(input.report_id);
    return ok(undefined);
  } catch (err) {
    return toActionResult(err);
  }
}

const outcomeSchema = z.object({
  report_id: uuidSchema,
  status: z.enum(["substantiated", "unsubstantiated", "referred", "closed"]),
  outcome: z.string().trim().min(3, "Say what the outcome is.").max(300),
  outcome_summary: z
    .string()
    .trim()
    .min(10, "Summarise the outcome. This is what the reporter can be told.")
    .max(8000),
  findings: z
    .string()
    .trim()
    .max(8000)
    .transform((value) => (value === "" ? null : value))
    .optional(),
  recommendation: z
    .string()
    .trim()
    .max(4000)
    .transform((value) => (value === "" ? null : value))
    .optional(),
  completed_on: z
    .string()
    .trim()
    .transform((value) => (value === "" ? null : value))
    .nullable()
    .optional(),
  close_report: z
    .string()
    .optional()
    .transform((value) => value === "on" || value === "true"),
});

/** Record the investigation's findings and the report's outcome together. */
export async function recordReportOutcomeAction(
  _prev: ActionResult | undefined,
  formData: FormData,
): Promise<ActionResult> {
  try {
    const input = parseOrThrow(outcomeSchema, formDataToObject(formData));
    if (input.completed_on) parseOrThrow(z.iso.date(), input.completed_on);

    const report = await loadReport(input.report_id);
    if (!report) return fail("NOT_FOUND", "Report not found.");
    const ctx = await requireReportHandler(report.company_id);

    const supabase = await getWhistleblowingSupabase();
    if (input.findings || input.recommendation || input.completed_on) {
      const { data: investigation } = await supabase
        .from("whistleblowing_investigations")
        .select("id")
        .eq("report_id", input.report_id)
        .order("created_at", { ascending: true })
        .limit(1);
      if (!investigation?.[0]) {
        return fail(
          "DEPENDENCY_INCOMPLETE",
          "Appoint an investigator first — findings belong to an investigation.",
        );
      }
      const { error: investigationError } = await supabase
        .from("whistleblowing_investigations")
        .update({
          findings: input.findings ?? null,
          recommendation: input.recommendation ?? null,
          completed_on: input.completed_on ?? null,
        })
        .eq("id", investigation[0].id);
      if (investigationError) return sqlFail(investigationError);
    }

    const closing = input.close_report || input.status === "closed";
    const { error } = await supabase
      .from("whistleblowing_reports")
      .update({
        status: input.status,
        outcome: input.outcome,
        outcome_summary: input.outcome_summary,
        closed_at: closing ? new Date().toISOString() : undefined,
        closed_by: closing ? ctx.userId : undefined,
      })
      .eq("id", input.report_id);
    if (error) return sqlFail(error);

    await writeAudit({
      action: "whistleblowing.outcome_recorded",
      entityType: "whistleblowing_reports",
      entityId: input.report_id,
      companyId: report.company_id,
      newValues: { reference: report.reference, status: input.status, closed: closing },
    });
    revalidateReport(input.report_id);
    return ok(undefined);
  } catch (err) {
    return toActionResult(err);
  }
}

const retaliationSchema = z.object({
  report_id: uuidSchema,
  retaliation_reported: z.enum(["yes", "no"]),
  retaliation_note: z
    .string()
    .trim()
    .min(10, "Record what the check found.")
    .max(4000),
  retaliation_check_due: z
    .string()
    .trim()
    .transform((value) => (value === "" ? null : value))
    .nullable()
    .optional(),
});

/**
 * Record a retaliation check. Retaliation against a reporter is the main risk
 * a speak-up scheme carries, so the check is a first-class record with its own
 * next-due date rather than a note buried in the thread.
 */
export async function recordRetaliationCheckAction(
  _prev: ActionResult | undefined,
  formData: FormData,
): Promise<ActionResult> {
  try {
    const input = parseOrThrow(retaliationSchema, formDataToObject(formData));
    if (input.retaliation_check_due) {
      parseOrThrow(z.iso.date(), input.retaliation_check_due);
    }
    const report = await loadReport(input.report_id);
    if (!report) return fail("NOT_FOUND", "Report not found.");
    await requireReportHandler(report.company_id);

    const supabase = await getWhistleblowingSupabase();
    const { error } = await supabase
      .from("whistleblowing_reports")
      .update({
        retaliation_reported: input.retaliation_reported === "yes",
        retaliation_note: input.retaliation_note,
        retaliation_check_due: input.retaliation_check_due ?? null,
      })
      .eq("id", input.report_id);
    if (error) return sqlFail(error);

    await writeAudit({
      action: "whistleblowing.retaliation_check_recorded",
      entityType: "whistleblowing_reports",
      entityId: input.report_id,
      companyId: report.company_id,
      newValues: {
        reference: report.reference,
        retaliation_reported: input.retaliation_reported === "yes",
      },
    });
    revalidateReport(input.report_id);
    return ok(undefined);
  } catch (err) {
    return toActionResult(err);
  }
}
