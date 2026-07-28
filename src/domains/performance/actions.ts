"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";

import { getServerSupabase } from "@/lib/database/server";
import { getAccessContext, requirePermissionInCompany } from "@/lib/permissions";
import { PERMISSIONS } from "@/lib/permissions/keys";
import { writeAudit } from "@/lib/audit";
import { fail, ok, toActionResult, type ActionResult } from "@/lib/errors";
import { formDataToObject, parseOrThrow, uuidSchema } from "@/lib/validation";

/**
 * Performance server actions.
 *
 * PRF-002 governs this module: no score is ever produced here. Every figure a
 * user sees comes from `calculate_review_score`, `explain_performance_review`,
 * `apply_calibration` or `finalise_performance_review`. The rules about
 * evidence, calibration and finalisation live in SQL; these actions call them
 * and pass the database's own refusal back to the caller word for word.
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

// Shared field shapes -------------------------------------------------------

const optionalUuid = z.preprocess(
  (v) => (v === "" || v === undefined ? null : v),
  uuidSchema.nullable(),
);

const optionalDate = z.preprocess(
  (v) => (v === "" || v === undefined ? null : v),
  z.iso.date({ message: "Enter a valid date" }).nullable(),
);

const checkbox = z.preprocess((v) => v === "on" || v === "true" || v === true, z.boolean());

function optionalText(max: number) {
  return z.preprocess(
    (v) => (v === "" || v === undefined ? null : v),
    z.string().trim().max(max).nullable(),
  );
}

function optionalNumber(min: number, max: number) {
  return z.preprocess(
    (v) => (v === "" || v === undefined ? null : Number(v)),
    z.number().min(min).max(max).nullable(),
  );
}

/**
 * A rating line as the review workspace posts it: the goal or competency it
 * belongs to, the point chosen on the cycle's scale, and the rater's comment.
 * The score is a scale point value — never a percentage and never a total.
 */
export interface RatingLineInput {
  id: string;
  score: number | null;
  comment: string | null;
}

const ratingLineSchema = z.object({
  id: uuidSchema,
  score: z.number().min(0).max(1000).nullable(),
  comment: z.preprocess(
    (v) => (v === "" || v === undefined ? null : v),
    z.string().trim().max(2000).nullable(),
  ),
});

const ratingPayloadSchema = z.object({
  reviewId: uuidSchema,
  comment: z.preprocess(
    (v) => (v === "" || v === undefined ? null : v),
    z.string().trim().max(4000).nullable(),
  ),
  goals: z.array(ratingLineSchema).max(200),
  competencies: z.array(ratingLineSchema).max(200),
});

/**
 * Recount the evidence behind every rating line of a review.
 *
 * `evidence_count` is what `finalise_performance_review` tests against the
 * cycle's `min_evidence_items`, so it must reflect the evidence actually
 * recorded rather than a number a reviewer typed. This counts stored evidence
 * rows — it derives no score — and is skipped for a finalised review, whose
 * rating lines the database has frozen.
 */
async function syncEvidenceCounts(
  supabase: Awaited<ReturnType<typeof getServerSupabase>>,
  review: { id: string; employee_id: string; cycle_id: string; status: string },
): Promise<void> {
  if (review.status === "finalised") return;

  const [{ data: evidence }, { data: goalRatings }, { data: competencyRatings }] =
    await Promise.all([
      supabase
        .from("performance_evidence")
        .select("goal_id, competency_id")
        .eq("employee_id", review.employee_id)
        .eq("cycle_id", review.cycle_id),
      supabase.from("review_goal_ratings").select("id, goal_id").eq("review_id", review.id),
      supabase
        .from("review_competency_ratings")
        .select("id, competency_id")
        .eq("review_id", review.id),
    ]);

  const byGoal = new Map<string, number>();
  const byCompetency = new Map<string, number>();
  for (const item of evidence ?? []) {
    if (item.goal_id) byGoal.set(item.goal_id, (byGoal.get(item.goal_id) ?? 0) + 1);
    if (item.competency_id) {
      byCompetency.set(
        item.competency_id,
        (byCompetency.get(item.competency_id) ?? 0) + 1,
      );
    }
  }

  await Promise.all([
    ...(goalRatings ?? []).map((row) =>
      supabase
        .from("review_goal_ratings")
        .update({ evidence_count: byGoal.get(row.goal_id) ?? 0 })
        .eq("id", row.id),
    ),
    ...(competencyRatings ?? []).map((row) =>
      supabase
        .from("review_competency_ratings")
        .update({ evidence_count: byCompetency.get(row.competency_id) ?? 0 })
        .eq("id", row.id),
    ),
  ]);
}

/** Fetch a review with the fields every action below needs, or fail. */
async function loadReview(
  supabase: Awaited<ReturnType<typeof getServerSupabase>>,
  reviewId: string,
) {
  const { data } = await supabase
    .from("performance_reviews")
    .select("id, company_id, cycle_id, employee_id, status, calculated_score, calibrated_score")
    .eq("id", reviewId)
    .maybeSingle();
  return data;
}

// ---------------------------------------------------------------------------
// Cycles
// ---------------------------------------------------------------------------

const cycleSchema = z
  .object({
    company_id: uuidSchema,
    code: z.string().trim().min(2).max(30).toUpperCase(),
    name: z.string().trim().min(3).max(150),
    cycle_type: z.enum(["annual", "mid_year", "quarterly", "probation", "project"]),
    period_start: z.iso.date({ message: "Enter a valid start date" }),
    period_end: z.iso.date({ message: "Enter a valid end date" }),
    rating_scale_id: uuidSchema,
    goal_weight_percent: z.preprocess((v) => Number(v), z.number().min(0).max(100)),
    competency_weight_percent: z.preprocess((v) => Number(v), z.number().min(0).max(100)),
    require_evidence_for_top_ratings: checkbox,
    min_evidence_items: z.preprocess((v) => Number(v), z.number().int().min(0).max(20)),
    require_calibration: checkbox,
    allow_self_assessment: checkbox,
    self_assessment_due: optionalDate,
    manager_review_due: optionalDate,
    calibration_due: optionalDate,
  })
  .refine((v) => v.period_end >= v.period_start, {
    message: "The period must end on or after it starts",
    path: ["period_end"],
  })
  .refine((v) => v.goal_weight_percent + v.competency_weight_percent === 100, {
    message: "Goal and competency weighting must add up to 100%",
    path: ["goal_weight_percent"],
  });

export async function createPerformanceCycleAction(
  _prev: ActionResult<{ cycleId: string }> | undefined,
  formData: FormData,
): Promise<ActionResult<{ cycleId: string }>> {
  try {
    const input = parseOrThrow(cycleSchema, formDataToObject(formData));
    const ctx = await requirePermissionInCompany(
      PERMISSIONS.PERFORMANCE_MANAGE,
      input.company_id,
    );
    const supabase = await getServerSupabase();

    const cycleId = crypto.randomUUID();
    const { error } = await supabase.from("performance_cycles").insert({
      id: cycleId,
      company_id: input.company_id,
      code: input.code,
      name: input.name,
      cycle_type: input.cycle_type,
      period_start: input.period_start,
      period_end: input.period_end,
      rating_scale_id: input.rating_scale_id,
      goal_weight_percent: input.goal_weight_percent,
      competency_weight_percent: input.competency_weight_percent,
      require_evidence_for_top_ratings: input.require_evidence_for_top_ratings,
      min_evidence_items: input.min_evidence_items,
      require_calibration: input.require_calibration,
      allow_self_assessment: input.allow_self_assessment,
      self_assessment_due: input.self_assessment_due,
      manager_review_due: input.manager_review_due,
      calibration_due: input.calibration_due,
      created_by: ctx.userId,
    });
    if (error) {
      if (error.code === "23505") {
        return fail("CONFLICT", "A cycle with that code already exists for this company.");
      }
      return sqlFail(error);
    }

    await writeAudit({
      action: "performance.cycle_created",
      entityType: "performance_cycles",
      entityId: cycleId,
      companyId: input.company_id,
      newValues: {
        code: input.code,
        goal_weight_percent: input.goal_weight_percent,
        competency_weight_percent: input.competency_weight_percent,
        require_calibration: input.require_calibration,
        min_evidence_items: input.min_evidence_items,
      },
    });
    revalidatePath("/performance");
    return ok({ cycleId });
  } catch (err) {
    return toActionResult(err);
  }
}

const CYCLE_STATUSES = [
  "draft",
  "goal_setting",
  "self_assessment",
  "manager_review",
  "calibration",
  "finalised",
  "closed",
  "cancelled",
] as const;

/**
 * Move a cycle to its next stage. `opened_at` is stamped the first time a
 * cycle leaves draft, so "when did this cycle open" survives later stages.
 */
export async function advanceCycleStatusAction(
  cycleId: string,
  status: (typeof CYCLE_STATUSES)[number],
): Promise<ActionResult<{ status: string }>> {
  try {
    const ctx = await getAccessContext();
    parseOrThrow(uuidSchema, cycleId);
    parseOrThrow(z.enum(CYCLE_STATUSES), status);
    const supabase = await getServerSupabase();

    const { data: cycle } = await supabase
      .from("performance_cycles")
      .select("id, company_id, code, status, opened_at")
      .eq("id", cycleId)
      .maybeSingle();
    if (!cycle) return fail("NOT_FOUND", "Performance cycle not found.");
    await requirePermissionInCompany(PERMISSIONS.PERFORMANCE_MANAGE, cycle.company_id);

    const { error } = await supabase
      .from("performance_cycles")
      .update({
        status,
        opened_at: cycle.opened_at ?? (status === "draft" ? null : new Date().toISOString()),
        finalised_at: status === "finalised" ? new Date().toISOString() : undefined,
        finalised_by: status === "finalised" ? ctx.userId : undefined,
        updated_by: ctx.userId,
      })
      .eq("id", cycleId);
    if (error) return sqlFail(error);

    await writeAudit({
      action: "performance.cycle_status_changed",
      entityType: "performance_cycles",
      entityId: cycleId,
      companyId: cycle.company_id,
      previousValues: { status: cycle.status },
      newValues: { status },
    });
    revalidatePath("/performance");
    revalidatePath(`/performance/cycles/${cycleId}`);
    return ok({ status });
  } catch (err) {
    return toActionResult(err);
  }
}

/**
 * Add employees to a cycle and open a review for each of them.
 *
 * The review row is what the workspace, the calibration panel and the
 * employee's own page all hang off, so a participant without one would be a
 * person nobody could rate. The reviewer defaults to the employee's current
 * line manager, matching who the database lets act on the review.
 */
export async function addCycleParticipantsAction(
  cycleId: string,
  employeeIds: string[],
): Promise<ActionResult<{ added: number }>> {
  try {
    await getAccessContext();
    parseOrThrow(uuidSchema, cycleId);
    const ids = parseOrThrow(z.array(uuidSchema).min(1).max(500), employeeIds);
    const supabase = await getServerSupabase();

    const { data: cycle } = await supabase
      .from("performance_cycles")
      .select("id, company_id, code")
      .eq("id", cycleId)
      .maybeSingle();
    if (!cycle) return fail("NOT_FOUND", "Performance cycle not found.");
    await requirePermissionInCompany(PERMISSIONS.PERFORMANCE_MANAGE, cycle.company_id);

    const { data: assignments } = await supabase
      .from("employee_assignments")
      .select("employee_id, manager_employee_id")
      .in("employee_id", ids)
      .is("effective_to", null);
    const managerByEmployee = new Map(
      (assignments ?? []).map((a) => [a.employee_id, a.manager_employee_id]),
    );

    const { error: participantError } = await supabase
      .from("performance_cycle_participants")
      .upsert(
        ids.map((employeeId) => ({
          cycle_id: cycleId,
          employee_id: employeeId,
          reviewer_employee_id: managerByEmployee.get(employeeId) ?? null,
        })),
        { onConflict: "cycle_id,employee_id", ignoreDuplicates: true },
      );
    if (participantError) return sqlFail(participantError);

    const { error: reviewError } = await supabase.from("performance_reviews").upsert(
      ids.map((employeeId) => ({
        company_id: cycle.company_id,
        cycle_id: cycleId,
        employee_id: employeeId,
        reviewer_employee_id: managerByEmployee.get(employeeId) ?? null,
        status: "not_started",
      })),
      { onConflict: "cycle_id,employee_id", ignoreDuplicates: true },
    );
    if (reviewError) return sqlFail(reviewError);

    await writeAudit({
      action: "performance.participants_added",
      entityType: "performance_cycles",
      entityId: cycleId,
      companyId: cycle.company_id,
      newValues: { cycle: cycle.code, employees: ids.length },
    });
    revalidatePath(`/performance/cycles/${cycleId}`);
    revalidatePath("/performance");
    return ok({ added: ids.length });
  } catch (err) {
    return toActionResult(err);
  }
}

// ---------------------------------------------------------------------------
// Goals
// ---------------------------------------------------------------------------

const goalSchema = z.object({
  cycle_id: uuidSchema,
  employee_id: uuidSchema,
  title: z.string().trim().min(3).max(200),
  description: optionalText(2000),
  goal_type: z.enum(["objective", "kra", "kpi", "development", "project"]),
  category: optionalText(60),
  measure: optionalText(300),
  target_value: optionalNumber(-1_000_000_000, 1_000_000_000),
  unit: optionalText(30),
  weight: z.preprocess((v) => Number(v), z.number().min(0).max(1000)),
  start_date: optionalDate,
  due_date: optionalDate,
});

export async function createGoalAction(
  _prev: ActionResult | undefined,
  formData: FormData,
): Promise<ActionResult> {
  try {
    const ctx = await getAccessContext();
    const input = parseOrThrow(goalSchema, formDataToObject(formData));
    const supabase = await getServerSupabase();

    const { data: cycle } = await supabase
      .from("performance_cycles")
      .select("id, company_id")
      .eq("id", input.cycle_id)
      .maybeSingle();
    if (!cycle) return fail("NOT_FOUND", "Performance cycle not found.");

    // Writing a goal is open to the employee, their manager, or a
    // performance.manage holder — the RLS policy is the boundary, so an
    // insert the caller may not make comes back as a policy refusal.
    const { data: created, error } = await supabase
      .from("employee_goals")
      .insert({
        company_id: cycle.company_id,
        cycle_id: input.cycle_id,
        employee_id: input.employee_id,
        title: input.title,
        description: input.description,
        goal_type: input.goal_type,
        category: input.category,
        measure: input.measure,
        target_value: input.target_value,
        unit: input.unit,
        weight: input.weight,
        start_date: input.start_date,
        due_date: input.due_date,
        created_by: ctx.userId,
      })
      .select("id")
      .maybeSingle();
    if (error) return sqlFail(error);
    if (!created) {
      return fail("FORBIDDEN", "You cannot set goals for this employee.");
    }

    await writeAudit({
      action: "performance.goal_created",
      entityType: "employee_goals",
      entityId: created.id,
      companyId: cycle.company_id,
      newValues: { title: input.title, weight: input.weight, type: input.goal_type },
    });
    revalidatePath(`/performance/cycles/${input.cycle_id}`);
    revalidatePath("/my/performance");
    return ok(undefined);
  } catch (err) {
    return toActionResult(err);
  }
}

const goalUpdateSchema = z.object({
  goal_id: uuidSchema,
  title: z.string().trim().min(3).max(200),
  description: optionalText(2000),
  measure: optionalText(300),
  target_value: optionalNumber(-1_000_000_000, 1_000_000_000),
  actual_value: optionalNumber(-1_000_000_000, 1_000_000_000),
  unit: optionalText(30),
  weight: z.preprocess((v) => Number(v), z.number().min(0).max(1000)),
  due_date: optionalDate,
  status: z.enum([
    "draft",
    "agreed",
    "in_progress",
    "achieved",
    "partially_achieved",
    "not_achieved",
    "withdrawn",
    "carried_forward",
  ]),
});

export async function updateGoalAction(
  _prev: ActionResult | undefined,
  formData: FormData,
): Promise<ActionResult> {
  try {
    const ctx = await getAccessContext();
    const input = parseOrThrow(goalUpdateSchema, formDataToObject(formData));
    const supabase = await getServerSupabase();

    const { data: goal } = await supabase
      .from("employee_goals")
      .select("id, company_id, cycle_id, status, weight")
      .eq("id", input.goal_id)
      .maybeSingle();
    if (!goal) return fail("NOT_FOUND", "Goal not found.");

    const { data: updated, error } = await supabase
      .from("employee_goals")
      .update({
        title: input.title,
        description: input.description,
        measure: input.measure,
        target_value: input.target_value,
        actual_value: input.actual_value,
        unit: input.unit,
        weight: input.weight,
        due_date: input.due_date,
        status: input.status,
        updated_by: ctx.userId,
      })
      .eq("id", input.goal_id)
      .select("id")
      .maybeSingle();
    if (error) return sqlFail(error);
    if (!updated) return fail("FORBIDDEN", "You cannot change this goal.");

    await writeAudit({
      action: "performance.goal_updated",
      entityType: "employee_goals",
      entityId: input.goal_id,
      companyId: goal.company_id,
      previousValues: { status: goal.status, weight: goal.weight },
      newValues: { status: input.status, weight: input.weight },
    });
    revalidatePath(`/performance/cycles/${goal.cycle_id}`);
    revalidatePath("/my/performance");
    return ok(undefined);
  } catch (err) {
    return toActionResult(err);
  }
}

/**
 * Agree a goal. Agreement is the point at which a goal starts counting towards
 * the review, so it is recorded with who agreed it and when.
 */
export async function agreeGoalAction(goalId: string): Promise<ActionResult> {
  try {
    const ctx = await getAccessContext();
    parseOrThrow(uuidSchema, goalId);
    const supabase = await getServerSupabase();

    const { data: goal } = await supabase
      .from("employee_goals")
      .select("id, company_id, cycle_id, status")
      .eq("id", goalId)
      .maybeSingle();
    if (!goal) return fail("NOT_FOUND", "Goal not found.");
    if (goal.status !== "draft") {
      return fail("CONFLICT", "Only a draft goal can be agreed.");
    }

    const { data: updated, error } = await supabase
      .from("employee_goals")
      .update({
        status: "agreed",
        agreed_at: new Date().toISOString(),
        agreed_by: ctx.userId,
        updated_by: ctx.userId,
      })
      .eq("id", goalId)
      .select("id")
      .maybeSingle();
    if (error) return sqlFail(error);
    if (!updated) return fail("FORBIDDEN", "You cannot agree this goal.");

    await writeAudit({
      action: "performance.goal_agreed",
      entityType: "employee_goals",
      entityId: goalId,
      companyId: goal.company_id,
      previousValues: { status: goal.status },
      newValues: { status: "agreed" },
    });
    revalidatePath(`/performance/cycles/${goal.cycle_id}`);
    revalidatePath("/my/performance");
    return ok(undefined);
  } catch (err) {
    return toActionResult(err);
  }
}

const progressSchema = z.object({
  goal_id: uuidSchema,
  update_date: z.iso.date({ message: "Enter a valid date" }),
  progress_percent: optionalNumber(0, 100),
  actual_value: optionalNumber(-1_000_000_000, 1_000_000_000),
  note: z.string().trim().min(3, "Say what changed").max(2000),
});

/**
 * Record a progress update. `goal_progress_updates` is append-only in the
 * database, so the history of a goal is itself evidence; the goal's own
 * latest figures are refreshed alongside it.
 */
export async function recordGoalProgressAction(
  _prev: ActionResult | undefined,
  formData: FormData,
): Promise<ActionResult> {
  try {
    const ctx = await getAccessContext();
    const input = parseOrThrow(progressSchema, formDataToObject(formData));
    const supabase = await getServerSupabase();

    const { data: goal } = await supabase
      .from("employee_goals")
      .select("id, company_id, cycle_id, status")
      .eq("id", input.goal_id)
      .maybeSingle();
    if (!goal) return fail("NOT_FOUND", "Goal not found.");

    const { error } = await supabase.from("goal_progress_updates").insert({
      goal_id: input.goal_id,
      update_date: input.update_date,
      progress_percent: input.progress_percent,
      actual_value: input.actual_value,
      note: input.note,
      updated_by: ctx.userId,
    });
    if (error) return sqlFail(error);

    await supabase
      .from("employee_goals")
      .update({
        progress_percent: input.progress_percent ?? undefined,
        actual_value: input.actual_value ?? undefined,
        status: goal.status === "agreed" ? "in_progress" : goal.status,
        updated_by: ctx.userId,
      })
      .eq("id", input.goal_id);

    await writeAudit({
      action: "performance.goal_progress_recorded",
      entityType: "employee_goals",
      entityId: input.goal_id,
      companyId: goal.company_id,
      newValues: {
        update_date: input.update_date,
        progress_percent: input.progress_percent,
      },
    });
    revalidatePath(`/performance/cycles/${goal.cycle_id}`);
    revalidatePath("/my/performance");
    return ok(undefined);
  } catch (err) {
    return toActionResult(err);
  }
}

// ---------------------------------------------------------------------------
// Evidence
// ---------------------------------------------------------------------------

const evidenceSchema = z.object({
  cycle_id: uuidSchema,
  employee_id: uuidSchema,
  goal_id: optionalUuid,
  competency_id: optionalUuid,
  evidence_type: z.enum([
    "note",
    "document",
    "metric",
    "feedback",
    "achievement",
    "incident",
  ]),
  title: z.string().trim().min(3).max(200),
  detail: optionalText(2000),
  evidence_date: z.iso.date({ message: "Enter a valid date" }),
  source: optionalText(200),
});

/**
 * Record evidence. The evidence count on the affected rating lines is
 * refreshed straight afterwards, because that count is what the database
 * tests when a top rating is finalised.
 */
export async function addPerformanceEvidenceAction(
  _prev: ActionResult | undefined,
  formData: FormData,
): Promise<ActionResult> {
  try {
    const ctx = await getAccessContext();
    const input = parseOrThrow(evidenceSchema, formDataToObject(formData));
    const supabase = await getServerSupabase();

    const { data: cycle } = await supabase
      .from("performance_cycles")
      .select("id, company_id")
      .eq("id", input.cycle_id)
      .maybeSingle();
    if (!cycle) return fail("NOT_FOUND", "Performance cycle not found.");

    const { data: created, error } = await supabase
      .from("performance_evidence")
      .insert({
        company_id: cycle.company_id,
        employee_id: input.employee_id,
        cycle_id: input.cycle_id,
        goal_id: input.goal_id,
        competency_id: input.competency_id,
        evidence_type: input.evidence_type,
        title: input.title,
        detail: input.detail,
        evidence_date: input.evidence_date,
        source: input.source,
        submitted_by: ctx.userId,
      })
      .select("id")
      .maybeSingle();
    if (error) return sqlFail(error);
    if (!created) {
      return fail("FORBIDDEN", "You cannot record evidence for this employee.");
    }

    const { data: review } = await supabase
      .from("performance_reviews")
      .select("id, company_id, cycle_id, employee_id, status")
      .eq("cycle_id", input.cycle_id)
      .eq("employee_id", input.employee_id)
      .maybeSingle();
    if (review) {
      await syncEvidenceCounts(supabase, review);
      revalidatePath(`/performance/reviews/${review.id}`);
    }

    await writeAudit({
      action: "performance.evidence_added",
      entityType: "performance_evidence",
      entityId: created.id,
      companyId: cycle.company_id,
      newValues: { title: input.title, type: input.evidence_type },
    });
    revalidatePath(`/performance/cycles/${input.cycle_id}`);
    revalidatePath("/my/performance");
    return ok(undefined);
  } catch (err) {
    return toActionResult(err);
  }
}

// ---------------------------------------------------------------------------
// Reviews
// ---------------------------------------------------------------------------

/**
 * Save an employee's own assessment. RLS lets the subject write their own
 * self scores and comment while the review is at self-assessment; anything
 * outside that comes back as a policy refusal rather than a silent no-op.
 */
export async function saveSelfAssessmentAction(payload: {
  reviewId: string;
  comment: string | null;
  goals: RatingLineInput[];
  competencies: RatingLineInput[];
}): Promise<ActionResult> {
  try {
    await getAccessContext();
    const input = parseOrThrow(ratingPayloadSchema, payload);
    const supabase = await getServerSupabase();

    const review = await loadReview(supabase, input.reviewId);
    if (!review) return fail("NOT_FOUND", "Review not found.");

    if (input.goals.length > 0) {
      const { error } = await supabase.from("review_goal_ratings").upsert(
        input.goals.map((line) => ({
          review_id: input.reviewId,
          goal_id: line.id,
          self_score: line.score,
          self_comment: line.comment,
        })),
        { onConflict: "review_id,goal_id" },
      );
      if (error) return sqlFail(error);
    }
    if (input.competencies.length > 0) {
      const { error } = await supabase.from("review_competency_ratings").upsert(
        input.competencies.map((line) => ({
          review_id: input.reviewId,
          competency_id: line.id,
          self_score: line.score,
          self_comment: line.comment,
        })),
        { onConflict: "review_id,competency_id" },
      );
      if (error) return sqlFail(error);
    }

    const { data: updated, error: reviewError } = await supabase
      .from("performance_reviews")
      .update({
        self_comment: input.comment,
        self_submitted_at: new Date().toISOString(),
      })
      .eq("id", input.reviewId)
      .select("id")
      .maybeSingle();
    if (reviewError) return sqlFail(reviewError);
    if (!updated) {
      return fail(
        "FORBIDDEN",
        "This review is not open for self-assessment at the moment.",
      );
    }

    await writeAudit({
      action: "performance.self_assessment_saved",
      entityType: "performance_reviews",
      entityId: input.reviewId,
      companyId: review.company_id,
      newValues: {
        goals_rated: input.goals.filter((line) => line.score !== null).length,
        competencies_rated: input.competencies.filter((line) => line.score !== null)
          .length,
      },
    });
    revalidatePath(`/performance/reviews/${input.reviewId}`);
    revalidatePath("/my/performance");
    return ok(undefined);
  } catch (err) {
    return toActionResult(err);
  }
}

/**
 * Save the reviewer's ratings. Scores are points on the cycle's own scale —
 * a trigger rejects anything outside it — and no total is produced here; the
 * score comes from `calculate_review_score` afterwards.
 */
export async function saveManagerRatingsAction(payload: {
  reviewId: string;
  comment: string | null;
  goals: RatingLineInput[];
  competencies: RatingLineInput[];
}): Promise<ActionResult> {
  try {
    await getAccessContext();
    const input = parseOrThrow(ratingPayloadSchema, payload);
    const supabase = await getServerSupabase();

    const review = await loadReview(supabase, input.reviewId);
    if (!review) return fail("NOT_FOUND", "Review not found.");

    if (input.goals.length > 0) {
      const { error } = await supabase.from("review_goal_ratings").upsert(
        input.goals.map((line) => ({
          review_id: input.reviewId,
          goal_id: line.id,
          manager_score: line.score,
          manager_comment: line.comment,
        })),
        { onConflict: "review_id,goal_id" },
      );
      if (error) return sqlFail(error);
    }
    if (input.competencies.length > 0) {
      const { error } = await supabase.from("review_competency_ratings").upsert(
        input.competencies.map((line) => ({
          review_id: input.reviewId,
          competency_id: line.id,
          manager_score: line.score,
          manager_comment: line.comment,
        })),
        { onConflict: "review_id,competency_id" },
      );
      if (error) return sqlFail(error);
    }

    const { data: updated, error: reviewError } = await supabase
      .from("performance_reviews")
      .update({
        manager_comment: input.comment,
        manager_submitted_at: new Date().toISOString(),
        status:
          review.status === "not_started" || review.status === "self_assessment"
            ? "manager_review"
            : review.status,
      })
      .eq("id", input.reviewId)
      .select("id")
      .maybeSingle();
    if (reviewError) return sqlFail(reviewError);
    if (!updated) return fail("FORBIDDEN", "You cannot rate this review.");

    await syncEvidenceCounts(supabase, review);

    await writeAudit({
      action: "performance.manager_ratings_saved",
      entityType: "performance_reviews",
      entityId: input.reviewId,
      companyId: review.company_id,
      newValues: {
        goals_rated: input.goals.filter((line) => line.score !== null).length,
        competencies_rated: input.competencies.filter((line) => line.score !== null)
          .length,
      },
    });
    revalidatePath(`/performance/reviews/${input.reviewId}`);
    return ok(undefined);
  } catch (err) {
    return toActionResult(err);
  }
}

/**
 * Ask the database to score the review. The figure and its decomposition are
 * produced by `calculate_review_score`; nothing is worked out here.
 */
export async function calculateReviewScoreAction(
  reviewId: string,
): Promise<ActionResult<{ score: number | null }>> {
  try {
    await getAccessContext();
    parseOrThrow(uuidSchema, reviewId);
    const supabase = await getServerSupabase();

    const review = await loadReview(supabase, reviewId);
    if (!review) return fail("NOT_FOUND", "Review not found.");

    const { data, error } = await supabase.rpc("calculate_review_score", {
      p_review: reviewId,
    });
    if (error) return sqlFail(error);

    await writeAudit({
      action: "performance.review_scored",
      entityType: "performance_reviews",
      entityId: reviewId,
      companyId: review.company_id,
      previousValues: { calculated_score: review.calculated_score },
      newValues: { calculated_score: data },
    });
    revalidatePath(`/performance/reviews/${reviewId}`);
    revalidatePath(`/performance/cycles/${review.cycle_id}`);
    return ok({ score: data as number | null });
  } catch (err) {
    return toActionResult(err);
  }
}

/**
 * Share the review with the employee. Until this happens RLS keeps the review
 * out of the employee's own view entirely: a draft opinion is not yet a
 * statement about them.
 */
export async function shareReviewAction(reviewId: string): Promise<ActionResult> {
  try {
    await getAccessContext();
    parseOrThrow(uuidSchema, reviewId);
    const supabase = await getServerSupabase();

    const review = await loadReview(supabase, reviewId);
    if (!review) return fail("NOT_FOUND", "Review not found.");
    if (review.calculated_score === null) {
      return fail(
        "DEPENDENCY_INCOMPLETE",
        "Calculate the score before sharing the review, so the employee sees how it was reached.",
      );
    }

    const { data: updated, error } = await supabase
      .from("performance_reviews")
      .update({ status: "shared", shared_at: new Date().toISOString() })
      .eq("id", reviewId)
      .select("id")
      .maybeSingle();
    if (error) return sqlFail(error);
    if (!updated) return fail("FORBIDDEN", "You cannot share this review.");

    await writeAudit({
      action: "performance.review_shared",
      entityType: "performance_reviews",
      entityId: reviewId,
      companyId: review.company_id,
      previousValues: { status: review.status },
      newValues: { status: "shared" },
    });
    revalidatePath(`/performance/reviews/${reviewId}`);
    revalidatePath(`/performance/cycles/${review.cycle_id}`);
    revalidatePath("/my/performance");
    return ok(undefined);
  } catch (err) {
    return toActionResult(err);
  }
}

/** The employee's own acknowledgement, in their own words. */
export async function acknowledgeReviewAction(
  reviewId: string,
  comment: string,
): Promise<ActionResult> {
  try {
    await getAccessContext();
    parseOrThrow(uuidSchema, reviewId);
    const note = parseOrThrow(
      z.string().trim().max(4000),
      comment ?? "",
    );
    const supabase = await getServerSupabase();

    const review = await loadReview(supabase, reviewId);
    if (!review) return fail("NOT_FOUND", "Review not found.");

    const { data: updated, error } = await supabase
      .from("performance_reviews")
      .update({
        status: "acknowledged",
        acknowledged_at: new Date().toISOString(),
        employee_acknowledgement: note === "" ? null : note,
      })
      .eq("id", reviewId)
      .select("id")
      .maybeSingle();
    if (error) return sqlFail(error);
    if (!updated) {
      return fail(
        "FORBIDDEN",
        "Only the employee this review is about can acknowledge it, and only once it has been shared.",
      );
    }

    await writeAudit({
      action: "performance.review_acknowledged",
      entityType: "performance_reviews",
      entityId: reviewId,
      companyId: review.company_id,
      previousValues: { status: review.status },
      newValues: { status: "acknowledged" },
    });
    revalidatePath(`/performance/reviews/${reviewId}`);
    revalidatePath("/my/performance");
    return ok(undefined);
  } catch (err) {
    return toActionResult(err);
  }
}

/**
 * Finalise the review. Every rule — all goals rated, top ratings evidenced,
 * calibration where the cycle demands it — is enforced by
 * `finalise_performance_review`, which also writes its own audit entry with
 * the calculated and calibrated scores side by side.
 */
export async function finaliseReviewAction(
  reviewId: string,
  note?: string,
): Promise<ActionResult<{ status: string }>> {
  try {
    await getAccessContext();
    parseOrThrow(uuidSchema, reviewId);
    const supabase = await getServerSupabase();

    const review = await loadReview(supabase, reviewId);
    if (!review) return fail("NOT_FOUND", "Review not found.");
    await requirePermissionInCompany(PERMISSIONS.PERFORMANCE_MANAGE, review.company_id);

    const { data, error } = await supabase.rpc("finalise_performance_review", {
      p_review: reviewId,
      p_note: note?.trim() ? note.trim() : undefined,
    });
    if (error) return sqlFail(error);

    revalidatePath(`/performance/reviews/${reviewId}`);
    revalidatePath(`/performance/cycles/${review.cycle_id}`);
    revalidatePath("/performance");
    revalidatePath("/my/performance");
    return ok({ status: (data as string | null) ?? "finalised" });
  } catch (err) {
    return toActionResult(err);
  }
}

// ---------------------------------------------------------------------------
// Calibration
// ---------------------------------------------------------------------------

const calibrationSessionSchema = z.object({
  cycle_id: uuidSchema,
  name: z.string().trim().min(3).max(150),
  comparison_basis: z.enum([
    "department",
    "grade",
    "position",
    "function",
    "company",
    "other",
  ]),
  department_id: optionalUuid,
  grade_id: optionalUuid,
  facilitator_employee_id: optionalUuid,
  scheduled_for: optionalDate,
  notes: optionalText(2000),
});

/**
 * Open a calibration session. The comparison basis is recorded because
 * comparing people in materially different roles is the classic unfairness
 * this session exists to avoid.
 */
export async function createCalibrationSessionAction(
  _prev: ActionResult<{ sessionId: string }> | undefined,
  formData: FormData,
): Promise<ActionResult<{ sessionId: string }>> {
  try {
    const input = parseOrThrow(calibrationSessionSchema, formDataToObject(formData));
    const supabase = await getServerSupabase();

    const { data: cycle } = await supabase
      .from("performance_cycles")
      .select("id, company_id")
      .eq("id", input.cycle_id)
      .maybeSingle();
    if (!cycle) return fail("NOT_FOUND", "Performance cycle not found.");
    const ctx = await requirePermissionInCompany(
      PERMISSIONS.PERFORMANCE_CALIBRATE,
      cycle.company_id,
    );

    const sessionId = crypto.randomUUID();
    const { error } = await supabase.from("calibration_sessions").insert({
      id: sessionId,
      company_id: cycle.company_id,
      cycle_id: input.cycle_id,
      name: input.name,
      comparison_basis: input.comparison_basis,
      department_id: input.department_id,
      grade_id: input.grade_id,
      facilitator_employee_id: input.facilitator_employee_id,
      scheduled_for: input.scheduled_for
        ? new Date(input.scheduled_for).toISOString()
        : null,
      notes: input.notes,
      status: "in_progress",
      created_by: ctx.userId,
    });
    if (error) return sqlFail(error);

    await writeAudit({
      action: "performance.calibration_session_created",
      entityType: "calibration_sessions",
      entityId: sessionId,
      companyId: cycle.company_id,
      newValues: { name: input.name, comparison_basis: input.comparison_basis },
    });
    revalidatePath(`/performance/cycles/${input.cycle_id}`);
    revalidatePath("/performance");
    return ok({ sessionId });
  } catch (err) {
    return toActionResult(err);
  }
}

/** Add a panellist to the session, recording who was in the room. */
export async function addCalibrationPanellistAction(
  _prev: ActionResult | undefined,
  formData: FormData,
): Promise<ActionResult> {
  try {
    const input = parseOrThrow(
      z.object({
        session_id: uuidSchema,
        employee_id: uuidSchema,
        role: z.enum(["facilitator", "panellist", "hr", "observer"]),
      }),
      formDataToObject(formData),
    );
    const supabase = await getServerSupabase();

    const { data: session } = await supabase
      .from("calibration_sessions")
      .select("id, company_id")
      .eq("id", input.session_id)
      .maybeSingle();
    if (!session) return fail("NOT_FOUND", "Calibration session not found.");
    await requirePermissionInCompany(
      PERMISSIONS.PERFORMANCE_CALIBRATE,
      session.company_id,
    );

    const { error } = await supabase.from("calibration_participants").insert({
      session_id: input.session_id,
      employee_id: input.employee_id,
      role: input.role,
    });
    if (error) {
      if (error.code === "23505") {
        return fail("CONFLICT", "That person is already on this panel.");
      }
      return sqlFail(error);
    }

    await writeAudit({
      action: "performance.calibration_panellist_added",
      entityType: "calibration_sessions",
      entityId: input.session_id,
      companyId: session.company_id,
      newValues: { role: input.role },
    });
    revalidatePath(`/performance/calibration/${input.session_id}`);
    return ok(undefined);
  } catch (err) {
    return toActionResult(err);
  }
}

/**
 * Apply a calibration adjustment.
 *
 * `apply_calibration` keeps the calculated score untouched beside the adjusted
 * one, refuses a reason shorter than ten characters, and writes its own audit
 * entry carrying that reason. Its refusals are passed back unchanged.
 */
export async function applyCalibrationAction(
  sessionId: string,
  reviewId: string,
  score: number,
  reason: string,
): Promise<ActionResult<{ score: number | null }>> {
  try {
    await getAccessContext();
    parseOrThrow(uuidSchema, sessionId);
    parseOrThrow(uuidSchema, reviewId);
    parseOrThrow(z.number().min(0).max(100), score);
    const supabase = await getServerSupabase();

    const { data, error } = await supabase.rpc("apply_calibration", {
      p_session: sessionId,
      p_review: reviewId,
      p_score: score,
      p_reason: reason ?? "",
    });
    if (error) return sqlFail(error);

    revalidatePath(`/performance/calibration/${sessionId}`);
    revalidatePath(`/performance/reviews/${reviewId}`);
    revalidatePath("/performance");
    return ok({ score: data as number | null });
  } catch (err) {
    return toActionResult(err);
  }
}

export async function closeCalibrationSessionAction(
  sessionId: string,
  notes?: string,
): Promise<ActionResult> {
  try {
    const ctx = await getAccessContext();
    parseOrThrow(uuidSchema, sessionId);
    const supabase = await getServerSupabase();

    const { data: session } = await supabase
      .from("calibration_sessions")
      .select("id, company_id, cycle_id, status, notes")
      .eq("id", sessionId)
      .maybeSingle();
    if (!session) return fail("NOT_FOUND", "Calibration session not found.");
    await requirePermissionInCompany(
      PERMISSIONS.PERFORMANCE_CALIBRATE,
      session.company_id,
    );
    if (session.status === "completed") {
      return fail("CONFLICT", "This calibration session is already completed.");
    }

    const { error } = await supabase
      .from("calibration_sessions")
      .update({
        status: "completed",
        completed_at: new Date().toISOString(),
        completed_by: ctx.userId,
        notes: notes?.trim() ? notes.trim() : session.notes,
        updated_by: ctx.userId,
      })
      .eq("id", sessionId);
    if (error) return sqlFail(error);

    await writeAudit({
      action: "performance.calibration_session_closed",
      entityType: "calibration_sessions",
      entityId: sessionId,
      companyId: session.company_id,
      previousValues: { status: session.status },
      newValues: { status: "completed" },
      reason: notes?.trim() ? notes.trim() : null,
    });
    revalidatePath(`/performance/calibration/${sessionId}`);
    revalidatePath(`/performance/cycles/${session.cycle_id}`);
    revalidatePath("/performance");
    return ok(undefined);
  } catch (err) {
    return toActionResult(err);
  }
}

// ---------------------------------------------------------------------------
// Improvement plans (PRF-003)
// ---------------------------------------------------------------------------

const planSchema = z
  .object({
    employee_id: uuidSchema,
    review_id: optionalUuid,
    reference: optionalText(40),
    reason: z.string().trim().min(10, "Explain why the plan is being started").max(2000),
    concerns: z.string().trim().min(10, "Set out the specific concerns").max(4000),
    support_offered: optionalText(4000),
    start_date: z.iso.date({ message: "Enter a valid start date" }),
    end_date: z.iso.date({ message: "Enter a valid end date" }),
    review_frequency_days: z.preprocess(
      (v) => Number(v),
      z.number().int().min(1).max(180),
    ),
    manager_employee_id: optionalUuid,
    hr_employee_id: optionalUuid,
  })
  .refine((v) => v.end_date >= v.start_date, {
    message: "The plan must end on or after it starts",
    path: ["end_date"],
  });

export async function createImprovementPlanAction(
  _prev: ActionResult<{ planId: string }> | undefined,
  formData: FormData,
): Promise<ActionResult<{ planId: string }>> {
  try {
    const ctx = await getAccessContext();
    const input = parseOrThrow(planSchema, formDataToObject(formData));
    const supabase = await getServerSupabase();

    const { data: employee } = await supabase
      .from("employees")
      .select("id, company_id")
      .eq("id", input.employee_id)
      .maybeSingle();
    if (!employee) return fail("NOT_FOUND", "Employee not found.");

    const planId = crypto.randomUUID();
    const { data: created, error } = await supabase
      .from("improvement_plans")
      .insert({
        id: planId,
        company_id: employee.company_id,
        employee_id: input.employee_id,
        review_id: input.review_id,
        reference: input.reference,
        reason: input.reason,
        concerns: input.concerns,
        support_offered: input.support_offered,
        start_date: input.start_date,
        end_date: input.end_date,
        review_frequency_days: input.review_frequency_days,
        manager_employee_id: input.manager_employee_id,
        hr_employee_id: input.hr_employee_id,
        created_by: ctx.userId,
      })
      .select("id")
      .maybeSingle();
    if (error) {
      if (error.code === "23505") {
        return fail("CONFLICT", "That plan reference is already in use.");
      }
      return sqlFail(error);
    }
    if (!created) {
      return fail("FORBIDDEN", "You cannot start an improvement plan for this employee.");
    }

    await writeAudit({
      action: "performance.improvement_plan_created",
      entityType: "improvement_plans",
      entityId: planId,
      companyId: employee.company_id,
      newValues: {
        employee_id: input.employee_id,
        start_date: input.start_date,
        end_date: input.end_date,
      },
    });
    revalidatePath("/performance/improvement-plans");
    return ok({ planId });
  } catch (err) {
    return toActionResult(err);
  }
}

/** Start the plan. A draft plan cannot be closed — only an active one can. */
export async function activateImprovementPlanAction(
  planId: string,
): Promise<ActionResult> {
  try {
    const ctx = await getAccessContext();
    parseOrThrow(uuidSchema, planId);
    const supabase = await getServerSupabase();

    const { data: plan } = await supabase
      .from("improvement_plans")
      .select("id, company_id, status")
      .eq("id", planId)
      .maybeSingle();
    if (!plan) return fail("NOT_FOUND", "Improvement plan not found.");
    if (plan.status !== "draft") {
      return fail("CONFLICT", `Only a draft plan can be started (this one is ${plan.status}).`);
    }

    const { data: updated, error } = await supabase
      .from("improvement_plans")
      .update({ status: "active", updated_by: ctx.userId })
      .eq("id", planId)
      .select("id")
      .maybeSingle();
    if (error) return sqlFail(error);
    if (!updated) return fail("FORBIDDEN", "You cannot change this improvement plan.");

    await writeAudit({
      action: "performance.improvement_plan_started",
      entityType: "improvement_plans",
      entityId: planId,
      companyId: plan.company_id,
      previousValues: { status: plan.status },
      newValues: { status: "active" },
    });
    revalidatePath(`/performance/improvement-plans/${planId}`);
    revalidatePath("/performance/improvement-plans");
    return ok(undefined);
  } catch (err) {
    return toActionResult(err);
  }
}

const objectiveSchema = z.object({
  plan_id: uuidSchema,
  title: z.string().trim().min(3).max(200),
  description: optionalText(2000),
  measure: z.string().trim().min(3, "State how this will be measured").max(500),
  target_date: optionalDate,
});

export async function addImprovementObjectiveAction(
  _prev: ActionResult | undefined,
  formData: FormData,
): Promise<ActionResult> {
  try {
    await getAccessContext();
    const input = parseOrThrow(objectiveSchema, formDataToObject(formData));
    const supabase = await getServerSupabase();

    const { data: plan } = await supabase
      .from("improvement_plans")
      .select("id, company_id")
      .eq("id", input.plan_id)
      .maybeSingle();
    if (!plan) return fail("NOT_FOUND", "Improvement plan not found.");

    const { data: created, error } = await supabase
      .from("improvement_plan_objectives")
      .insert({
        plan_id: input.plan_id,
        title: input.title,
        description: input.description,
        measure: input.measure,
        target_date: input.target_date,
      })
      .select("id")
      .maybeSingle();
    if (error) return sqlFail(error);
    if (!created) return fail("FORBIDDEN", "You cannot change this improvement plan.");

    await writeAudit({
      action: "performance.improvement_objective_added",
      entityType: "improvement_plan_objectives",
      entityId: created.id,
      companyId: plan.company_id,
      newValues: { plan_id: input.plan_id, title: input.title },
    });
    revalidatePath(`/performance/improvement-plans/${input.plan_id}`);
    return ok(undefined);
  } catch (err) {
    return toActionResult(err);
  }
}

const objectiveAssessmentSchema = z.object({
  objective_id: uuidSchema,
  status: z.enum(["met", "partially_met", "not_met", "withdrawn"]),
  assessment_note: z
    .string()
    .trim()
    .min(5, "Record what was observed")
    .max(2000),
});

/**
 * Assess an objective. Closing a plan as successful or unsuccessful requires
 * every objective to have been assessed, so this is the control that makes
 * that possible.
 */
export async function assessImprovementObjectiveAction(
  _prev: ActionResult | undefined,
  formData: FormData,
): Promise<ActionResult> {
  try {
    await getAccessContext();
    const input = parseOrThrow(objectiveAssessmentSchema, formDataToObject(formData));
    const supabase = await getServerSupabase();

    const { data: objective } = await supabase
      .from("improvement_plan_objectives")
      .select("id, plan_id, status")
      .eq("id", input.objective_id)
      .maybeSingle();
    if (!objective) return fail("NOT_FOUND", "Objective not found.");

    const { data: plan } = await supabase
      .from("improvement_plans")
      .select("id, company_id")
      .eq("id", objective.plan_id)
      .maybeSingle();

    const { data: updated, error } = await supabase
      .from("improvement_plan_objectives")
      .update({ status: input.status, assessment_note: input.assessment_note })
      .eq("id", input.objective_id)
      .select("id")
      .maybeSingle();
    if (error) return sqlFail(error);
    if (!updated) return fail("FORBIDDEN", "You cannot assess this objective.");

    await writeAudit({
      action: "performance.improvement_objective_assessed",
      entityType: "improvement_plan_objectives",
      entityId: input.objective_id,
      companyId: plan?.company_id ?? null,
      previousValues: { status: objective.status },
      newValues: { status: input.status },
      reason: input.assessment_note,
    });
    revalidatePath(`/performance/improvement-plans/${objective.plan_id}`);
    return ok(undefined);
  } catch (err) {
    return toActionResult(err);
  }
}

const checkinSchema = z.object({
  plan_id: uuidSchema,
  checkin_date: z.iso.date({ message: "Enter a valid date" }),
  progress_summary: z
    .string()
    .trim()
    .min(10, "Summarise what was discussed")
    .max(4000),
  employee_comment: optionalText(4000),
  support_provided: optionalText(4000),
  is_on_track: z.preprocess(
    (v) => (v === "" || v === undefined ? null : v === "true" || v === "on"),
    z.boolean().nullable(),
  ),
});

export async function addImprovementCheckinAction(
  _prev: ActionResult | undefined,
  formData: FormData,
): Promise<ActionResult> {
  try {
    const ctx = await getAccessContext();
    const input = parseOrThrow(checkinSchema, formDataToObject(formData));
    const supabase = await getServerSupabase();

    const { data: plan } = await supabase
      .from("improvement_plans")
      .select("id, company_id, manager_employee_id")
      .eq("id", input.plan_id)
      .maybeSingle();
    if (!plan) return fail("NOT_FOUND", "Improvement plan not found.");

    const { data: created, error } = await supabase
      .from("improvement_plan_checkins")
      .insert({
        plan_id: input.plan_id,
        checkin_date: input.checkin_date,
        conducted_by: plan.manager_employee_id,
        progress_summary: input.progress_summary,
        employee_comment: input.employee_comment,
        support_provided: input.support_provided,
        is_on_track: input.is_on_track,
        created_by: ctx.userId,
      })
      .select("id")
      .maybeSingle();
    if (error) return sqlFail(error);
    if (!created) return fail("FORBIDDEN", "You cannot record a check-in on this plan.");

    await writeAudit({
      action: "performance.improvement_checkin_recorded",
      entityType: "improvement_plan_checkins",
      entityId: created.id,
      companyId: plan.company_id,
      newValues: { plan_id: input.plan_id, checkin_date: input.checkin_date },
    });
    revalidatePath(`/performance/improvement-plans/${input.plan_id}`);
    return ok(undefined);
  } catch (err) {
    return toActionResult(err);
  }
}

/**
 * Close, extend or cancel an improvement plan.
 *
 * `close_improvement_plan` requires assessed objectives, at least one recorded
 * check-in and a written outcome, and writes its own audit entry with that
 * outcome. Its refusals reach the user unchanged.
 */
export async function closeImprovementPlanAction(
  planId: string,
  action: "successful" | "unsuccessful" | "extend" | "cancel",
  note: string,
  newEnd?: string,
): Promise<ActionResult<{ status: string }>> {
  try {
    await getAccessContext();
    parseOrThrow(uuidSchema, planId);
    parseOrThrow(
      z.enum(["successful", "unsuccessful", "extend", "cancel"]),
      action,
    );
    if (newEnd) parseOrThrow(z.iso.date({ message: "Enter a valid date" }), newEnd);
    const supabase = await getServerSupabase();

    const { data: plan } = await supabase
      .from("improvement_plans")
      .select("id, company_id")
      .eq("id", planId)
      .maybeSingle();
    if (!plan) return fail("NOT_FOUND", "Improvement plan not found.");
    await requirePermissionInCompany(PERMISSIONS.PERFORMANCE_MANAGE, plan.company_id);

    const { data, error } = await supabase.rpc("close_improvement_plan", {
      p_plan: planId,
      p_action: action,
      p_note: note ?? "",
      p_new_end: newEnd || undefined,
    });
    if (error) return sqlFail(error);

    revalidatePath(`/performance/improvement-plans/${planId}`);
    revalidatePath("/performance/improvement-plans");
    revalidatePath("/performance");
    return ok({ status: (data as string | null) ?? action });
  } catch (err) {
    return toActionResult(err);
  }
}
