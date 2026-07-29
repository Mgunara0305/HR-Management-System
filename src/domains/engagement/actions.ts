"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";

import { getServerSupabase } from "@/lib/database/server";
import { getAdminSupabase } from "@/lib/database/admin";
import {
  getAccessContext,
  requirePermissionInCompany,
  type AccessContext,
} from "@/lib/permissions";
import { PERMISSIONS } from "@/lib/permissions/keys";
import { writeAudit, type AuditEntry } from "@/lib/audit";
import { log } from "@/lib/logging";
import { fail, ok, toActionResult, type ActionResult } from "@/lib/errors";
import type { Json } from "@/lib/database/types";
import { formDataToObject, parseOrThrow, uuidSchema } from "@/lib/validation";
import {
  DETAIL_MIN,
  MINIMUM_RESPONSES_FLOOR,
  REASON_MIN,
  tenureBand,
} from "@/domains/engagement/format";

/**
 * Engagement server actions — surveys, suggestions and recognition.
 *
 * Two promises run through this module, and both are kept by not writing the
 * code that would break them.
 *
 * **An anonymous survey stores no respondent link.** `survey_responses` has an
 * `employee_id` column because a named survey needs one; a trigger refuses to
 * accept a value there when the survey is anonymous. This module never
 * computes one for an anonymous survey in the first place, so the trigger is a
 * second line of defence rather than the only one. The demographics a response
 * does carry are limited to what the survey declared it would report on, and
 * the database strips anything else.
 *
 * **An anonymous route is not audited to a person.** Every other action here
 * writes an ordinary audit entry, which `app.write_audit` stamps with
 * `auth.uid()`. For an anonymous survey response or an anonymous suggestion
 * that stamp would identify exactly the person the anonymity exists to
 * protect, so those two paths write their entry through a client that carries
 * no user and send no IP address with it: the entry records that something was
 * submitted, and nothing about who submitted it.
 *
 * Nothing in this module computes a survey statistic. Results come from
 * `survey_results`, which applies the survey's own minimum before returning
 * anything.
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

/**
 * Record that something happened without recording who did it.
 *
 * `app.write_audit` stamps the calling user, so an entry written through the
 * responder's own session would name them. The service-role client carries no
 * user at all, so the entry lands with a null actor, and no IP address is
 * passed. If service-role is not configured on this server, nothing is
 * written: a gap in the audit trail is a smaller failure than an anonymous
 * response with a name attached to it.
 */
async function writeUnattributedAudit(
  entry: Omit<AuditEntry, "reason" | "approvalReference">,
): Promise<void> {
  try {
    const supabase = getAdminSupabase();
    const { error } = await supabase.rpc("write_audit_entry", {
      p_action: entry.action,
      p_entity_type: entry.entityType,
      p_entity_id: entry.entityId ?? undefined,
      p_company_id: entry.companyId ?? undefined,
      p_new_values: entry.newValues ?? undefined,
    });
    if (error) {
      log.error("audit.anonymous_write_failed", {
        action: entry.action,
        error: error.message,
      });
    }
  } catch (err) {
    log.error("audit.anonymous_write_failed", {
      action: entry.action,
      error: err instanceof Error ? err.message : "unknown",
    });
  }
}

function revalidateEngagement(surveyId?: string): void {
  revalidatePath("/engagement");
  revalidatePath("/engagement/recognition");
  revalidatePath("/my/engagement");
  if (surveyId) revalidatePath(`/engagement/surveys/${surveyId}`);
}

/** Mirror the write policies on the engagement tables. */
async function requireEngagementManager(companyId: string): Promise<AccessContext> {
  return requirePermissionInCompany(PERMISSIONS.ENGAGEMENT_MANAGE, companyId);
}

/** The caller's own employee record, or null when no record is linked. */
async function currentEmployee() {
  const supabase = await getServerSupabase();
  const { data: employeeId } = await supabase.rpc("current_employee_id");
  if (!employeeId) return null;
  const { data } = await supabase
    .from("employees")
    .select("id, company_id, original_hire_date, current_start_date")
    .eq("id", employeeId)
    .maybeSingle();
  return data;
}

/** Does the caller hold engagement management here? Asked of the database. */
async function holdsManagement(companyId: string): Promise<boolean> {
  const supabase = await getServerSupabase();
  const { data } = await supabase.rpc("user_has_permission_in_company", {
    perm: PERMISSIONS.ENGAGEMENT_MANAGE,
    target_company: companyId,
  });
  return data === true;
}

const checkbox = z
  .string()
  .optional()
  .transform((value) => value === "on" || value === "true");

const optionalText = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .transform((value) => (value === "" ? null : value))
    .optional();

const optionalDate = z
  .string()
  .trim()
  .transform((value) => (value === "" ? null : value))
  .nullable()
  .optional();

// ===========================================================================
// Surveys
// ===========================================================================

const surveySchema = z.object({
  company_id: uuidSchema,
  code: z
    .string()
    .trim()
    .min(2, "Give the survey a short code people can quote.")
    .max(40)
    .toUpperCase(),
  title: z.string().trim().min(5, "Give the survey a title.").max(200),
  description: optionalText(1000),
  purpose: optionalText(1000),
  survey_type: z.enum([
    "engagement",
    "pulse",
    "onboarding",
    "exit",
    "training",
    "custom",
  ]),
  is_anonymous: checkbox,
  minimum_responses_to_report: z.preprocess(
    (value) => (value === "" || value === undefined ? undefined : Number(value)),
    z
      .number({ message: "Say how many responses a group needs before it is reported." })
      .int("Use a whole number.")
      .min(
        MINIMUM_RESPONSES_FLOOR,
        `The database will not accept fewer than ${MINIMUM_RESPONSES_FLOOR}: below that, a group identifies its members.`,
      )
      .max(500),
  ),
  report_by_department: checkbox,
  report_by_grade: checkbox,
  report_by_branch: checkbox,
  report_by_tenure: checkbox,
  opens_on: optionalDate,
  closes_on: optionalDate,
});

/**
 * Create a survey.
 *
 * The attributes ticked here are the only ones a response will ever carry.
 * Everything else is discarded by the database at response time, so a survey
 * cannot be narrowed after the fact into groups small enough to identify
 * somebody.
 */
export async function createSurveyAction(
  _prev: ActionResult<{ surveyId: string }> | undefined,
  formData: FormData,
): Promise<ActionResult<{ surveyId: string }>> {
  try {
    const ctx = await getAccessContext();
    const input = parseOrThrow(surveySchema, formDataToObject(formData));
    await requireEngagementManager(input.company_id);

    if (
      input.opens_on &&
      input.closes_on &&
      input.closes_on < input.opens_on
    ) {
      return fail("VALIDATION_ERROR", "A survey cannot close before it opens.", {
        closes_on: ["A survey cannot close before it opens."],
      });
    }

    const supabase = await getServerSupabase();
    const surveyId = crypto.randomUUID();
    const { error } = await supabase.from("surveys").insert({
      id: surveyId,
      company_id: input.company_id,
      code: input.code,
      title: input.title,
      description: input.description ?? null,
      purpose: input.purpose ?? null,
      survey_type: input.survey_type,
      is_anonymous: input.is_anonymous,
      minimum_responses_to_report: input.minimum_responses_to_report,
      report_by_department: input.report_by_department,
      report_by_grade: input.report_by_grade,
      report_by_branch: input.report_by_branch,
      report_by_tenure: input.report_by_tenure,
      opens_on: input.opens_on ?? null,
      closes_on: input.closes_on ?? null,
      status: "draft",
      created_by: ctx.userId,
    });
    if (error) {
      if (error.code === "23505") {
        return fail("CONFLICT", "That code is already used by another survey.");
      }
      return sqlFail(error);
    }

    await writeAudit({
      action: "engagement.survey_created",
      entityType: "surveys",
      entityId: surveyId,
      companyId: input.company_id,
      newValues: {
        code: input.code,
        survey_type: input.survey_type,
        is_anonymous: input.is_anonymous,
        minimum_responses_to_report: input.minimum_responses_to_report,
        report_by_department: input.report_by_department,
        report_by_grade: input.report_by_grade,
        report_by_branch: input.report_by_branch,
        report_by_tenure: input.report_by_tenure,
      },
    });
    revalidateEngagement(surveyId);
    return ok({ surveyId });
  } catch (err) {
    return toActionResult(err);
  }
}

const questionSchema = z.object({
  survey_id: uuidSchema,
  question: z.string().trim().min(5, "Write the question out.").max(500),
  question_type: z.enum([
    "scale",
    "single_choice",
    "multiple_choice",
    "yes_no",
    "free_text",
  ]),
  scale_min: z.preprocess(
    (value) => (value === "" || value === undefined ? undefined : Number(value)),
    z.number().int().min(0).max(100).optional(),
  ),
  scale_max: z.preprocess(
    (value) => (value === "" || value === undefined ? undefined : Number(value)),
    z.number().int().min(1).max(100).optional(),
  ),
  scale_min_label: optionalText(120),
  scale_max_label: optionalText(120),
  /** One choice per line. */
  choices: optionalText(2000),
  is_required: checkbox,
  may_identify_respondent: checkbox,
});

/**
 * Add a question to a survey.
 *
 * Free text is where anonymity most often breaks — people describe their own
 * situation — so the flag that says so travels with the question and is shown
 * to respondents and reporters alike. It is set automatically for free text
 * and can be set on any other question that invites the same.
 */
export async function addSurveyQuestionAction(
  _prev: ActionResult | undefined,
  formData: FormData,
): Promise<ActionResult> {
  try {
    const input = parseOrThrow(questionSchema, formDataToObject(formData));
    const supabase = await getServerSupabase();

    const { data: survey } = await supabase
      .from("surveys")
      .select("id, company_id, status")
      .eq("id", input.survey_id)
      .maybeSingle();
    if (!survey) return fail("NOT_FOUND", "Survey not found.");
    await requireEngagementManager(survey.company_id);

    if (survey.status !== "draft") {
      return fail(
        "CONFLICT",
        "Questions can only be added while the survey is still a draft. Changing them once people have answered would make the answers mean different things.",
      );
    }

    const isScale = input.question_type === "scale";
    const needsChoices =
      input.question_type === "single_choice" ||
      input.question_type === "multiple_choice";

    if (isScale) {
      if (input.scale_min === undefined || input.scale_max === undefined) {
        return fail("VALIDATION_ERROR", "Give the scale a lowest and a highest value.", {
          scale_min: ["A scale needs both ends."],
        });
      }
      if (input.scale_max <= input.scale_min) {
        return fail("VALIDATION_ERROR", "The top of the scale must be above the bottom.", {
          scale_max: ["The top of the scale must be above the bottom."],
        });
      }
    }

    const choiceList = needsChoices
      ? (input.choices ?? "")
          .split("\n")
          .map((choice) => choice.trim())
          .filter((choice) => choice !== "")
      : [];
    if (needsChoices && choiceList.length < 2) {
      return fail("VALIDATION_ERROR", "List at least two choices, one per line.", {
        choices: ["List at least two choices, one per line."],
      });
    }

    // The next place in the order, read from what is already there. A unique
    // constraint on (survey, order) catches a race.
    const { data: last } = await supabase
      .from("survey_questions")
      .select("question_order")
      .eq("survey_id", input.survey_id)
      .order("question_order", { ascending: false })
      .limit(1)
      .maybeSingle();
    const questionOrder = (last?.question_order ?? 0) + 1;

    const { error } = await supabase.from("survey_questions").insert({
      survey_id: input.survey_id,
      question_order: questionOrder,
      question: input.question,
      question_type: input.question_type,
      scale_min: isScale ? (input.scale_min ?? null) : null,
      scale_max: isScale ? (input.scale_max ?? null) : null,
      scale_min_label: isScale ? (input.scale_min_label ?? null) : null,
      scale_max_label: isScale ? (input.scale_max_label ?? null) : null,
      choices: needsChoices ? (choiceList as unknown as Json) : null,
      is_required: input.is_required,
      // Free text can always identify whoever wrote it, whatever was ticked.
      may_identify_respondent:
        input.question_type === "free_text" || input.may_identify_respondent,
    });
    if (error) {
      if (error.code === "23505") {
        return fail("CONFLICT", "Another question was added at the same time. Try again.");
      }
      return sqlFail(error);
    }

    await writeAudit({
      action: "engagement.survey_question_added",
      entityType: "survey_questions",
      entityId: input.survey_id,
      companyId: survey.company_id,
      newValues: {
        question_order: questionOrder,
        question_type: input.question_type,
        is_required: input.is_required,
      },
    });
    revalidateEngagement(input.survey_id);
    return ok(undefined);
  } catch (err) {
    return toActionResult(err);
  }
}

/**
 * Open a survey for responses, or close it.
 *
 * The insert policy on `survey_responses` only accepts a response while the
 * survey is open, so closing one actually stops it rather than merely hiding
 * the form.
 */
export async function setSurveyStatusAction(
  surveyId: string,
  status: "open" | "closed",
): Promise<ActionResult> {
  try {
    const ctx = await getAccessContext();
    parseOrThrow(uuidSchema, surveyId);
    parseOrThrow(z.enum(["open", "closed"]), status);

    const supabase = await getServerSupabase();
    const { data: survey } = await supabase
      .from("surveys")
      .select("id, company_id, status, published_at")
      .eq("id", surveyId)
      .maybeSingle();
    if (!survey) return fail("NOT_FOUND", "Survey not found.");
    await requireEngagementManager(survey.company_id);

    if (status === "open") {
      const { data: questions } = await supabase
        .from("survey_questions")
        .select("id")
        .eq("survey_id", surveyId)
        .limit(1);
      if (!questions || questions.length === 0) {
        return fail(
          "VALIDATION_ERROR",
          "Add at least one question before opening the survey.",
        );
      }
    }

    const { error } = await supabase
      .from("surveys")
      .update({
        status,
        published_at:
          status === "open" && survey.published_at === null
            ? new Date().toISOString()
            : survey.published_at,
        updated_by: ctx.userId,
      })
      .eq("id", surveyId);
    if (error) return sqlFail(error);

    await writeAudit({
      action: status === "open" ? "engagement.survey_opened" : "engagement.survey_closed",
      entityType: "surveys",
      entityId: surveyId,
      companyId: survey.company_id,
      previousValues: { status: survey.status },
      newValues: { status },
    });
    revalidateEngagement(surveyId);
    return ok(undefined);
  } catch (err) {
    return toActionResult(err);
  }
}

// ---------------------------------------------------------------------------
// Responding
// ---------------------------------------------------------------------------

const respondSchema = z.object({ survey_id: uuidSchema });

/**
 * Submit a response and its answers.
 *
 * On an anonymous survey no employee id is computed, let alone sent: the
 * respondent's own record is read only for the demographics the survey
 * declared, and those are stored on the response with no link back. On a named
 * survey the respondent is recorded, because that is what the survey said it
 * would do.
 *
 * The answers arrive as `answer_<question id>` fields, and the response is
 * built from the questions the survey actually has, so nothing a form sends
 * for a question belonging to another survey can be stored.
 */
export async function submitSurveyResponseAction(
  _prev: ActionResult | undefined,
  formData: FormData,
): Promise<ActionResult> {
  try {
    await getAccessContext();
    const input = parseOrThrow(respondSchema, formDataToObject(formData));
    const supabase = await getServerSupabase();

    const { data: survey } = await supabase
      .from("surveys")
      .select(
        "id, company_id, title, status, is_anonymous, report_by_department, report_by_grade, report_by_branch, report_by_tenure",
      )
      .eq("id", input.survey_id)
      .maybeSingle();
    if (!survey) return fail("NOT_FOUND", "That survey is not open to you.");
    await requirePermissionInCompany(
      PERMISSIONS.ENGAGEMENT_RESPOND,
      survey.company_id,
    );

    if (survey.status !== "open") {
      return fail(
        "CONFLICT",
        "This survey is not open, so a response cannot be recorded.",
      );
    }

    const { data: questions } = await supabase
      .from("survey_questions")
      .select("*")
      .eq("survey_id", survey.id)
      .order("question_order");
    const questionRows = questions ?? [];
    if (questionRows.length === 0) {
      return fail("NOT_FOUND", "This survey has no questions yet.");
    }

    const answers: Array<{
      question_id: string;
      numeric_answer: number | null;
      text_answer: string | null;
      choice_answer: Json | null;
    }> = [];

    for (const question of questionRows) {
      const key = `answer_${question.id}`;
      const values = formData
        .getAll(key)
        .filter((value): value is string => typeof value === "string")
        .map((value) => value.trim())
        .filter((value) => value !== "");

      if (values.length === 0) {
        if (question.is_required) {
          return fail("VALIDATION_ERROR", "Answer every required question.", {
            [key]: ["This one has to be answered."],
          });
        }
        continue;
      }

      if (question.question_type === "scale") {
        const numeric = Number(values[0]);
        if (!Number.isFinite(numeric)) {
          return fail("VALIDATION_ERROR", "Choose a point on the scale.", {
            [key]: ["Choose a point on the scale."],
          });
        }
        if (
          (question.scale_min !== null && numeric < question.scale_min) ||
          (question.scale_max !== null && numeric > question.scale_max)
        ) {
          return fail("VALIDATION_ERROR", "That answer is off the scale.", {
            [key]: ["That answer is off the scale."],
          });
        }
        answers.push({
          question_id: question.id,
          numeric_answer: numeric,
          text_answer: null,
          choice_answer: null,
        });
      } else if (question.question_type === "free_text") {
        answers.push({
          question_id: question.id,
          numeric_answer: null,
          text_answer: values[0].slice(0, 8000),
          choice_answer: null,
        });
      } else if (question.question_type === "multiple_choice") {
        answers.push({
          question_id: question.id,
          numeric_answer: null,
          text_answer: null,
          choice_answer: values as unknown as Json,
        });
      } else {
        answers.push({
          question_id: question.id,
          numeric_answer: null,
          text_answer: null,
          choice_answer: values[0] as unknown as Json,
        });
      }
    }

    if (answers.length === 0) {
      return fail("VALIDATION_ERROR", "Answer at least one question before sending.");
    }

    const employee = await currentEmployee();
    if (!survey.is_anonymous && !employee) {
      return fail(
        "NOT_FOUND",
        "This survey records who answered, and no employee record is linked to your account. Contact HR.",
      );
    }

    // Only what the survey declared. Anything else is stripped by the database
    // anyway; it is not gathered here so it is never in flight.
    let departmentId: string | null = null;
    let gradeId: string | null = null;
    let branchId: string | null = null;
    let band: string | null = null;

    const wantsAssignment =
      survey.report_by_department || survey.report_by_grade || survey.report_by_branch;
    if (employee && wantsAssignment) {
      const { data: assignment } = await supabase
        .from("employee_assignments")
        .select("department_id, job_grade_id, branch_id")
        .eq("employee_id", employee.id)
        .is("effective_to", null)
        .order("effective_from", { ascending: false })
        .limit(1)
        .maybeSingle();
      if (survey.report_by_department) departmentId = assignment?.department_id ?? null;
      if (survey.report_by_grade) gradeId = assignment?.job_grade_id ?? null;
      if (survey.report_by_branch) branchId = assignment?.branch_id ?? null;
    }
    if (employee && survey.report_by_tenure) {
      band = tenureBand(employee.original_hire_date ?? employee.current_start_date);
    }

    const responseId = crypto.randomUUID();
    const { error: responseError } = await supabase.from("survey_responses").insert({
      id: responseId,
      survey_id: survey.id,
      // An anonymous survey gets no respondent. The value is not computed for
      // one, so there is nothing here to leak, forget to clear, or override.
      employee_id: survey.is_anonymous ? null : (employee?.id ?? null),
      department_id: departmentId,
      grade_id: gradeId,
      branch_id: branchId,
      tenure_band: band,
    });
    if (responseError) return sqlFail(responseError);

    const { error: answerError } = await supabase.from("survey_answers").insert(
      answers.map((answer) => ({ response_id: responseId, ...answer })),
    );
    if (answerError) {
      // The response row cannot be removed — nothing may delete one — but a
      // response with no answers contributes to no result, so the figures stay
      // right. Say what happened rather than pretending it worked.
      return sqlFail(answerError);
    }

    if (survey.is_anonymous) {
      await writeUnattributedAudit({
        action: "engagement.survey_responded",
        entityType: "surveys",
        entityId: survey.id,
        companyId: survey.company_id,
        newValues: { anonymous: true, answers: answers.length },
      });
    } else {
      await writeAudit({
        action: "engagement.survey_responded",
        entityType: "survey_responses",
        entityId: responseId,
        companyId: survey.company_id,
        newValues: { survey_id: survey.id, anonymous: false, answers: answers.length },
      });
    }

    revalidateEngagement(survey.id);
    return ok(undefined);
  } catch (err) {
    return toActionResult(err);
  }
}

// ===========================================================================
// Suggestions
// ===========================================================================

const suggestionSchema = z.object({
  company_id: uuidSchema,
  title: z.string().trim().min(5, "Say in a line what the idea is.").max(200),
  detail: z
    .string()
    .trim()
    .min(DETAIL_MIN, "Give enough detail for somebody to act on it.")
    .max(8000),
  category: optionalText(60),
  is_anonymous: checkbox,
});

/**
 * Make a suggestion, named or anonymous.
 *
 * An anonymous suggestion carries no submitter — the database refuses one —
 * and is not audited to a person. A named one is recorded in the usual way,
 * which is what makes it possible to come back to whoever made it.
 */
export async function submitSuggestionAction(
  _prev: ActionResult<{ reference: string | null }> | undefined,
  formData: FormData,
): Promise<ActionResult<{ reference: string | null }>> {
  try {
    await getAccessContext();
    const input = parseOrThrow(suggestionSchema, formDataToObject(formData));
    await requirePermissionInCompany(
      PERMISSIONS.ENGAGEMENT_RESPOND,
      input.company_id,
    );

    const supabase = await getServerSupabase();

    let submitterId: string | null = null;
    if (!input.is_anonymous) {
      const employee = await currentEmployee();
      if (!employee) {
        return fail(
          "NOT_FOUND",
          "No employee record is linked to your account, so a suggestion cannot be recorded in your name. Send it anonymously instead.",
        );
      }
      submitterId = employee.id;
    }

    // A quotable reference. Losing the sequence must not lose the idea, so a
    // suggestion is still recorded when no number can be allocated.
    const { data: allocated } = await supabase.rpc("allocate_number", {
      p_company_id: input.company_id,
      p_entity: "suggestion",
    });
    const reference = allocated
      ? `SUG-${new Date().getFullYear()}-${allocated}`
      : null;

    const suggestionId = crypto.randomUUID();
    const { error } = await supabase.from("suggestions").insert({
      id: suggestionId,
      company_id: input.company_id,
      reference,
      is_anonymous: input.is_anonymous,
      submitted_by_employee_id: submitterId,
      title: input.title,
      detail: input.detail,
      category: input.category ?? null,
      status: "received",
    });
    if (error) return sqlFail(error);

    // The title and detail stay on the suggestion; the audit entry records
    // only that one arrived, and by which route.
    if (input.is_anonymous) {
      await writeUnattributedAudit({
        action: "engagement.suggestion_made",
        entityType: "suggestions",
        entityId: suggestionId,
        companyId: input.company_id,
        newValues: { reference, anonymous: true },
      });
    } else {
      await writeAudit({
        action: "engagement.suggestion_made",
        entityType: "suggestions",
        entityId: suggestionId,
        companyId: input.company_id,
        newValues: { reference, anonymous: false },
      });
    }

    revalidateEngagement();
    return ok({ reference });
  } catch (err) {
    return toActionResult(err);
  }
}

const reviewSchema = z.object({
  suggestion_id: uuidSchema,
  status: z.enum([
    "under_review",
    "accepted",
    "implemented",
    "declined",
    "duplicate",
  ]),
  response: z
    .string()
    .trim()
    .min(REASON_MIN, "Say what is happening with it. Somebody took the trouble to write it.")
    .max(4000),
  estimated_benefit: optionalText(500),
  implemented_on: optionalDate,
});

/**
 * Review a suggestion.
 *
 * A decision without a reason is what makes a suggestion scheme die, so the
 * response is required here. It is shown to whoever made the suggestion, when
 * they made it in their own name.
 */
export async function reviewSuggestionAction(
  _prev: ActionResult | undefined,
  formData: FormData,
): Promise<ActionResult> {
  try {
    const input = parseOrThrow(reviewSchema, formDataToObject(formData));
    const supabase = await getServerSupabase();

    const { data: suggestion } = await supabase
      .from("suggestions")
      .select("id, company_id, status, reference")
      .eq("id", input.suggestion_id)
      .maybeSingle();
    if (!suggestion) return fail("NOT_FOUND", "Suggestion not found.");
    await requireEngagementManager(suggestion.company_id);

    const decided = input.status !== "under_review";
    const employee = await currentEmployee();

    const { error } = await supabase
      .from("suggestions")
      .update({
        status: input.status,
        response: input.response,
        estimated_benefit: input.estimated_benefit ?? null,
        implemented_on:
          input.status === "implemented"
            ? (input.implemented_on ?? new Date().toISOString().slice(0, 10))
            : (input.implemented_on ?? null),
        reviewer_employee_id: employee?.id ?? null,
        decided_at: decided ? new Date().toISOString() : null,
      })
      .eq("id", input.suggestion_id);
    if (error) return sqlFail(error);

    await writeAudit({
      action: "engagement.suggestion_reviewed",
      entityType: "suggestions",
      entityId: input.suggestion_id,
      companyId: suggestion.company_id,
      previousValues: { status: suggestion.status },
      newValues: { status: input.status, reference: suggestion.reference },
    });
    revalidateEngagement();
    return ok(undefined);
  } catch (err) {
    return toActionResult(err);
  }
}

// ===========================================================================
// Recognition
// ===========================================================================

const recognitionTypeSchema = z.object({
  type_id: z
    .string()
    .trim()
    .transform((value) => (value === "" ? null : value))
    .nullable()
    .optional(),
  company_id: uuidSchema,
  code: z.string().trim().min(2, "Give the award a short code.").max(30).toUpperCase(),
  name: z.string().trim().min(2, "Give the award a name.").max(120),
  description: optionalText(500),
  has_monetary_value: checkbox,
  default_amount: z.preprocess(
    (value) => (value === "" || value === undefined ? undefined : Number(value)),
    z.number().min(0).max(1_000_000_000).optional(),
  ),
  currency_code: z
    .string()
    .trim()
    .toUpperCase()
    .max(3)
    .transform((value) => (value === "" ? null : value))
    .optional(),
  requires_approval: checkbox,
  is_archived: checkbox,
});

/**
 * Create or amend a kind of recognition.
 *
 * Whether an award carries money, and whether that has to be approved, is
 * configuration — different organisations answer it differently, and the
 * database enforces whatever answer is recorded here.
 */
export async function saveRecognitionTypeAction(
  _prev: ActionResult | undefined,
  formData: FormData,
): Promise<ActionResult> {
  try {
    const input = parseOrThrow(recognitionTypeSchema, formDataToObject(formData));
    if (input.type_id) parseOrThrow(uuidSchema, input.type_id);
    await requireEngagementManager(input.company_id);

    if (input.has_monetary_value && !input.currency_code) {
      return fail(
        "VALIDATION_ERROR",
        "An award that carries money needs a currency.",
        { currency_code: ["An award that carries money needs a currency."] },
      );
    }

    const supabase = await getServerSupabase();
    const values = {
      company_id: input.company_id,
      code: input.code,
      name: input.name,
      description: input.description ?? null,
      has_monetary_value: input.has_monetary_value,
      default_amount: input.has_monetary_value ? (input.default_amount ?? null) : null,
      currency_code: input.has_monetary_value ? (input.currency_code ?? null) : null,
      requires_approval: input.requires_approval,
      is_archived: input.is_archived,
    };

    const typeId = input.type_id ?? crypto.randomUUID();
    const { error } = input.type_id
      ? await supabase.from("recognition_types").update(values).eq("id", input.type_id)
      : await supabase.from("recognition_types").insert({ id: typeId, ...values });
    if (error) {
      if (error.code === "23505") {
        return fail("CONFLICT", "That code is already used by another award.");
      }
      return sqlFail(error);
    }

    await writeAudit({
      action: input.type_id
        ? "engagement.recognition_type_updated"
        : "engagement.recognition_type_created",
      entityType: "recognition_types",
      entityId: typeId,
      companyId: input.company_id,
      newValues: {
        code: input.code,
        has_monetary_value: input.has_monetary_value,
        requires_approval: input.requires_approval,
        is_archived: input.is_archived,
      },
    });
    revalidateEngagement();
    return ok(undefined);
  } catch (err) {
    return toActionResult(err);
  }
}

const recognitionSchema = z.object({
  company_id: uuidSchema,
  recognition_type_id: uuidSchema,
  employee_id: uuidSchema,
  nominated_by_employee_id: z
    .string()
    .trim()
    .transform((value) => (value === "" ? null : value))
    .nullable()
    .optional(),
  reason: z
    .string()
    .trim()
    .min(REASON_MIN, "Say what they actually did. That is the recognition.")
    .max(2000),
  awarded_on: optionalDate,
  is_public: checkbox,
  monetary_amount: z.preprocess(
    (value) => (value === "" || value === undefined ? undefined : Number(value)),
    z.number().min(0).max(1_000_000_000).optional(),
  ),
  /** Ticked by somebody who can approve the payment attached to an award. */
  approve_payment: checkbox,
});

/**
 * Give recognition, or nominate somebody for it.
 *
 * Whoever runs engagement can award directly; anybody else nominates, and the
 * nomination is recorded in their name because the row-level policy accepts it
 * on no other terms. Two refusals come from the database and are passed
 * through in its own words: nobody nominates themselves, and recognition
 * carrying a payment is not awarded until the payment has been approved.
 */
export async function giveRecognitionAction(
  _prev: ActionResult | undefined,
  formData: FormData,
): Promise<ActionResult> {
  try {
    const ctx = await getAccessContext();
    const input = parseOrThrow(recognitionSchema, formDataToObject(formData));
    if (input.nominated_by_employee_id) {
      parseOrThrow(uuidSchema, input.nominated_by_employee_id);
    }

    const manages = await holdsManagement(input.company_id);
    if (!manages) {
      await requirePermissionInCompany(
        PERMISSIONS.ENGAGEMENT_RESPOND,
        input.company_id,
      );
    }

    const supabase = await getServerSupabase();
    const { data: type } = await supabase
      .from("recognition_types")
      .select("id, name, has_monetary_value, default_amount, currency_code, requires_approval, is_archived")
      .eq("id", input.recognition_type_id)
      .maybeSingle();
    if (!type) return fail("NOT_FOUND", "That kind of recognition is not available.");
    if (type.is_archived) {
      return fail("CONFLICT", "That kind of recognition has been archived.");
    }

    const employee = await currentEmployee();
    // A nomination is only accepted from the person making it, so without an
    // employee record there is nothing to record it against.
    if (!manages && !employee) {
      return fail(
        "NOT_FOUND",
        "No employee record is linked to your account, so a nomination cannot be recorded in your name.",
      );
    }
    const nominatedBy = manages
      ? (input.nominated_by_employee_id ?? employee?.id ?? null)
      : (employee?.id ?? null);

    const amount = type.has_monetary_value
      ? (input.monetary_amount ?? type.default_amount ?? null)
      : null;

    const recognitionId = crypto.randomUUID();
    const { error } = await supabase.from("recognitions").insert({
      id: recognitionId,
      company_id: input.company_id,
      recognition_type_id: input.recognition_type_id,
      employee_id: input.employee_id,
      nominated_by_employee_id: nominatedBy,
      reason: input.reason,
      awarded_on: input.awarded_on ?? new Date().toISOString().slice(0, 10),
      is_public: input.is_public,
      // Only somebody who can award attaches money to one.
      monetary_amount: manages ? amount : null,
      currency_code: manages && amount !== null ? type.currency_code : null,
      status: manages ? "awarded" : "nominated",
      // Approving is a separate act from awarding, and the database checks
      // that it happened before it lets a paid award through.
      approved_by: manages && input.approve_payment ? ctx.userId : null,
      approved_at:
        manages && input.approve_payment ? new Date().toISOString() : null,
      created_by: ctx.userId,
    });
    if (error) return sqlFail(error);

    await writeAudit({
      action: manages
        ? "engagement.recognition_awarded"
        : "engagement.recognition_nominated",
      entityType: "recognitions",
      entityId: recognitionId,
      companyId: input.company_id,
      newValues: {
        recognition_type_id: input.recognition_type_id,
        employee_id: input.employee_id,
        status: manages ? "awarded" : "nominated",
        is_public: input.is_public,
        carries_payment: manages && amount !== null,
      },
    });
    revalidateEngagement();
    return ok(undefined);
  } catch (err) {
    return toActionResult(err);
  }
}
