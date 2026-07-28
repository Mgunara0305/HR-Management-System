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
 * Recruitment writes: workforce requests, vacancies and adverts, candidates,
 * applications and their pipeline, interviews and scorecards, checks, offers,
 * and conversion of an accepted candidate into an employee record.
 *
 * Candidate rows are personal data about people outside the organisation, so
 * nothing here copies candidate identity into the audit payload — audit
 * entries carry references, statuses and field names only.
 */

const HUB_PATH = "/recruitment";
const REQUESTS_PATH = "/recruitment/requests";
const CANDIDATES_PATH = "/recruitment/candidates";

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

// Shared field helpers --------------------------------------------------------

const checkbox = z.preprocess((v) => v === "on", z.boolean());

const requiredInt = (min: number, max: number) =>
  z.preprocess(
    (v) => (v === "" || v === undefined ? undefined : Number(v)),
    z.number().int().min(min).max(max),
  );

const optionalNumber = (min: number, max: number) =>
  z.preprocess(
    (v) => (v === "" || v === undefined ? null : Number(v)),
    z.number().min(min).max(max).nullable(),
  );

const optionalInt = (min: number, max: number) =>
  z.preprocess(
    (v) => (v === "" || v === undefined ? null : Number(v)),
    z.number().int().min(min).max(max).nullable(),
  );

const optionalText = (max: number) =>
  z.preprocess(
    (v) => (v === "" || v === undefined ? null : v),
    z.string().trim().max(max).nullable(),
  );

const optionalUuid = z.preprocess(
  (v) => (v === "" || v === undefined ? null : v),
  uuidSchema.nullable(),
);

const optionalDate = z.preprocess(
  (v) => (v === "" || v === undefined ? null : v),
  z.iso.date({ message: "Enter a valid date" }).nullable(),
);

const optionalCurrency = z.preprocess(
  (v) => (v === "" || v === undefined ? null : v),
  z
    .string()
    .trim()
    .regex(/^[A-Za-z]{3}$/, "Use a three-letter currency code")
    .toUpperCase()
    .nullable(),
);

const referenceField = z
  .string()
  .trim()
  .min(3, "Use at least 3 characters")
  .max(40, "Use 40 characters or fewer");

const EMPLOYMENT_TYPES = [
  "permanent",
  "fixed_term",
  "contract",
  "temporary",
  "intern",
  "consultant",
] as const;

/** A datetime-local value carries no zone; interpret it in the server's zone. */
const localDateTime = z.string().trim().min(10, "Enter a date and time");

function toIso(value: string): string {
  return new Date(value).toISOString();
}

// Lookups used to scope a permission check to the owning company --------------

async function loadApplicationScope(applicationId: string) {
  const supabase = await getServerSupabase();
  const { data } = await supabase
    .from("applications")
    .select("id, company_id, vacancy_id, candidate_id, stage_id, status, reference")
    .eq("id", applicationId)
    .maybeSingle();
  return data;
}

async function loadInterviewScope(interviewId: string) {
  const supabase = await getServerSupabase();
  const { data } = await supabase
    .from("interviews")
    .select("id, application_id, round_number, interview_type")
    .eq("id", interviewId)
    .maybeSingle();
  return data;
}

// ---------------------------------------------------------------------------
// Workforce requests — headcount must be granted before a vacancy can exist
// ---------------------------------------------------------------------------

const workforceRequestSchema = z.object({
  company_id: uuidSchema,
  reference: referenceField,
  job_title: z.string().trim().min(2, "Enter the job title").max(150),
  department_id: optionalUuid,
  branch_id: optionalUuid,
  position_id: optionalUuid,
  grade_id: optionalUuid,
  headcount: requiredInt(1, 500),
  employment_type: z.enum(EMPLOYMENT_TYPES),
  request_type: z.enum(["new", "replacement", "conversion"]),
  replacing_employee_id: optionalUuid,
  justification: z
    .string()
    .trim()
    .min(20, "Explain why this headcount is needed (at least 20 characters)")
    .max(2000),
  is_budgeted: checkbox,
  budget_reference: optionalText(120),
  budget_amount: optionalNumber(0, 100_000_000),
  currency_code: optionalCurrency,
  required_by: optionalDate,
  /** "submit" sends it straight to the approver; "draft" keeps it editable. */
  intent: z.enum(["draft", "submit"]),
});

export async function createWorkforceRequestAction(
  _prev: ActionResult<{ requestId: string }> | undefined,
  formData: FormData,
): Promise<ActionResult<{ requestId: string }>> {
  try {
    const ctx = await getAccessContext();
    const input = parseOrThrow(workforceRequestSchema, formDataToObject(formData));
    await requirePermissionInCompany(PERMISSIONS.RECRUITMENT_MANAGE, input.company_id);
    const supabase = await getServerSupabase();

    const requestId = crypto.randomUUID();
    const submitted = input.intent === "submit";
    const { error } = await supabase.from("workforce_requests").insert({
      id: requestId,
      company_id: input.company_id,
      reference: input.reference,
      job_title: input.job_title,
      department_id: input.department_id,
      branch_id: input.branch_id,
      position_id: input.position_id,
      grade_id: input.grade_id,
      headcount: input.headcount,
      employment_type: input.employment_type,
      request_type: input.request_type,
      replacing_employee_id: input.replacing_employee_id,
      justification: input.justification,
      is_budgeted: input.is_budgeted,
      budget_reference: input.budget_reference,
      budget_amount: input.budget_amount,
      currency_code: input.currency_code,
      required_by: input.required_by,
      status: submitted ? "submitted" : "draft",
      submitted_at: submitted ? new Date().toISOString() : null,
      requested_by: ctx.userId,
      created_by: ctx.userId,
    });
    if (error) {
      if (error.code === "23505") {
        return fail("CONFLICT", "That reference is already used in this company.");
      }
      return sqlFail(error);
    }

    await writeAudit({
      action: "recruitment.workforce_request_created",
      entityType: "workforce_requests",
      entityId: requestId,
      companyId: input.company_id,
      newValues: {
        reference: input.reference,
        job_title: input.job_title,
        headcount: input.headcount,
        status: submitted ? "submitted" : "draft",
      },
      reason: input.justification,
    });
    revalidatePath(REQUESTS_PATH);
    revalidatePath(HUB_PATH);
    return ok({ requestId });
  } catch (err) {
    return toActionResult(err);
  }
}

export async function submitWorkforceRequestAction(
  requestId: string,
): Promise<ActionResult<{ status: string }>> {
  try {
    await getAccessContext();
    parseOrThrow(uuidSchema, requestId);
    const supabase = await getServerSupabase();

    const { data: request } = await supabase
      .from("workforce_requests")
      .select("id, company_id, status, reference, headcount")
      .eq("id", requestId)
      .maybeSingle();
    if (!request) return fail("NOT_FOUND", "Workforce request not found.");
    await requirePermissionInCompany(PERMISSIONS.RECRUITMENT_MANAGE, request.company_id);
    if (request.status !== "draft") {
      return fail(
        "CONFLICT",
        `Only a draft request can be submitted (this one is ${request.status}).`,
      );
    }

    const { error } = await supabase
      .from("workforce_requests")
      .update({ status: "submitted", submitted_at: new Date().toISOString() })
      .eq("id", requestId);
    if (error) return sqlFail(error);

    await writeAudit({
      action: "recruitment.workforce_request_submitted",
      entityType: "workforce_requests",
      entityId: requestId,
      companyId: request.company_id,
      previousValues: { status: request.status },
      newValues: { status: "submitted", reference: request.reference },
    });
    revalidatePath(REQUESTS_PATH);
    revalidatePath(HUB_PATH);
    return ok({ status: "submitted" });
  } catch (err) {
    return toActionResult(err);
  }
}

/**
 * Approve or reject submitted headcount. The database refuses an approval by
 * the person who raised the request; that message is surfaced verbatim.
 */
export async function decideWorkforceRequestAction(
  requestId: string,
  action: "approve" | "reject",
  note?: string,
): Promise<ActionResult<{ status: string }>> {
  try {
    await getAccessContext();
    parseOrThrow(uuidSchema, requestId);
    const supabase = await getServerSupabase();

    const { data: request } = await supabase
      .from("workforce_requests")
      .select("id, company_id, status, reference, headcount, job_title")
      .eq("id", requestId)
      .maybeSingle();
    if (!request) return fail("NOT_FOUND", "Workforce request not found.");
    await requirePermissionInCompany(PERMISSIONS.RECRUITMENT_APPROVE, request.company_id);

    if (action === "reject" && (!note || note.trim().length < 5)) {
      return fail("VALIDATION_ERROR", "A rejection must record a reason.");
    }

    const { data, error } = await supabase.rpc("decide_workforce_request", {
      p_request: requestId,
      p_action: action,
      p_note: note?.trim() || undefined,
    });
    if (error) return sqlFail(error);

    await writeAudit({
      action: "recruitment.workforce_request_decided",
      entityType: "workforce_requests",
      entityId: requestId,
      companyId: request.company_id,
      previousValues: { status: request.status },
      newValues: {
        status: data ?? action,
        reference: request.reference,
        headcount: request.headcount,
      },
      reason: note?.trim() ?? null,
    });
    revalidatePath(REQUESTS_PATH);
    revalidatePath(HUB_PATH);
    return ok({ status: data ?? action });
  } catch (err) {
    return toActionResult(err);
  }
}

// ---------------------------------------------------------------------------
// Vacancies
// ---------------------------------------------------------------------------

const createVacancySchema = z.object({
  company_id: uuidSchema,
  workforce_request_id: uuidSchema,
  reference: referenceField,
  title: z.string().trim().min(2, "Enter the vacancy title").max(150),
  position_id: optionalUuid,
  department_id: optionalUuid,
  branch_id: optionalUuid,
  grade_id: optionalUuid,
  employment_type: z.enum(EMPLOYMENT_TYPES),
  headcount: requiredInt(1, 500),
  summary: optionalText(2000),
  responsibilities: optionalText(4000),
  requirements: optionalText(4000),
  min_salary: optionalNumber(0, 100_000_000),
  max_salary: optionalNumber(0, 100_000_000),
  salary_currency: optionalCurrency,
  salary_visible: checkbox,
  opened_on: optionalDate,
  target_start_date: optionalDate,
  status: z.enum(["draft", "open"]),
});

/**
 * Open a vacancy against approved headcount. The database refuses a vacancy
 * on a request that was never approved, and refuses to exceed the approved
 * headcount — both messages reach the user unchanged.
 */
export async function createVacancyAction(
  _prev: ActionResult<{ vacancyId: string }> | undefined,
  formData: FormData,
): Promise<ActionResult<{ vacancyId: string }>> {
  try {
    const ctx = await getAccessContext();
    const input = parseOrThrow(createVacancySchema, formDataToObject(formData));
    await requirePermissionInCompany(PERMISSIONS.RECRUITMENT_MANAGE, input.company_id);
    if (
      input.min_salary !== null &&
      input.max_salary !== null &&
      input.max_salary < input.min_salary
    ) {
      return fail("VALIDATION_ERROR", "The maximum salary cannot be below the minimum.");
    }
    const supabase = await getServerSupabase();

    const vacancyId = crypto.randomUUID();
    const { error } = await supabase.from("vacancies").insert({
      id: vacancyId,
      company_id: input.company_id,
      workforce_request_id: input.workforce_request_id,
      reference: input.reference,
      title: input.title,
      position_id: input.position_id,
      department_id: input.department_id,
      branch_id: input.branch_id,
      grade_id: input.grade_id,
      employment_type: input.employment_type,
      headcount: input.headcount,
      summary: input.summary,
      responsibilities: input.responsibilities,
      requirements: input.requirements,
      min_salary: input.min_salary,
      max_salary: input.max_salary,
      salary_currency: input.salary_currency,
      salary_visible: input.salary_visible,
      opened_on: input.opened_on ?? new Date().toISOString().slice(0, 10),
      target_start_date: input.target_start_date,
      status: input.status,
      created_by: ctx.userId,
    });
    if (error) {
      if (error.code === "23505") {
        return fail("CONFLICT", "That reference is already used in this company.");
      }
      return sqlFail(error);
    }

    await writeAudit({
      action: "recruitment.vacancy_created",
      entityType: "vacancies",
      entityId: vacancyId,
      companyId: input.company_id,
      newValues: {
        reference: input.reference,
        title: input.title,
        headcount: input.headcount,
        status: input.status,
        workforce_request_id: input.workforce_request_id,
      },
    });
    revalidatePath(REQUESTS_PATH);
    revalidatePath(HUB_PATH);
    return ok({ vacancyId });
  } catch (err) {
    return toActionResult(err);
  }
}

const updateVacancySchema = z.object({
  vacancy_id: uuidSchema,
  title: z.string().trim().min(2, "Enter the vacancy title").max(150),
  employment_type: z.enum(EMPLOYMENT_TYPES),
  headcount: requiredInt(1, 500),
  hiring_manager_id: optionalUuid,
  recruiter_id: optionalUuid,
  summary: optionalText(2000),
  responsibilities: optionalText(4000),
  requirements: optionalText(4000),
  min_salary: optionalNumber(0, 100_000_000),
  max_salary: optionalNumber(0, 100_000_000),
  salary_currency: optionalCurrency,
  salary_visible: checkbox,
  target_start_date: optionalDate,
  closed_on: optionalDate,
  status: z.enum(["draft", "open", "on_hold", "filled", "closed", "cancelled"]),
  close_reason: optionalText(500),
});

/**
 * Edit an existing vacancy. Department, position and grade are inherited from
 * the approved workforce request and are not editable here — the request is
 * the record that authorised them.
 */
export async function updateVacancyAction(
  _prev: ActionResult | undefined,
  formData: FormData,
): Promise<ActionResult> {
  try {
    const ctx = await getAccessContext();
    const input = parseOrThrow(updateVacancySchema, formDataToObject(formData));
    const supabase = await getServerSupabase();

    const { data: vacancy } = await supabase
      .from("vacancies")
      .select("id, company_id, reference, status, headcount")
      .eq("id", input.vacancy_id)
      .maybeSingle();
    if (!vacancy) return fail("NOT_FOUND", "Vacancy not found.");
    await requirePermissionInCompany(PERMISSIONS.RECRUITMENT_MANAGE, vacancy.company_id);

    if (
      input.min_salary !== null &&
      input.max_salary !== null &&
      input.max_salary < input.min_salary
    ) {
      return fail("VALIDATION_ERROR", "The maximum salary cannot be below the minimum.");
    }
    if (
      (input.status === "closed" || input.status === "cancelled") &&
      (input.close_reason ?? "").length < 5
    ) {
      return fail("VALIDATION_ERROR", "Record why this vacancy is being closed.");
    }

    const { error } = await supabase
      .from("vacancies")
      .update({
        title: input.title,
        employment_type: input.employment_type,
        headcount: input.headcount,
        hiring_manager_id: input.hiring_manager_id,
        recruiter_id: input.recruiter_id,
        summary: input.summary,
        responsibilities: input.responsibilities,
        requirements: input.requirements,
        min_salary: input.min_salary,
        max_salary: input.max_salary,
        salary_currency: input.salary_currency,
        salary_visible: input.salary_visible,
        target_start_date: input.target_start_date,
        closed_on: input.closed_on,
        status: input.status,
        close_reason: input.close_reason,
        updated_by: ctx.userId,
      })
      .eq("id", input.vacancy_id);
    if (error) return sqlFail(error);

    await writeAudit({
      action: "recruitment.vacancy_updated",
      entityType: "vacancies",
      entityId: input.vacancy_id,
      companyId: vacancy.company_id,
      previousValues: { status: vacancy.status, headcount: vacancy.headcount },
      newValues: {
        status: input.status,
        headcount: input.headcount,
        title: input.title,
        salary_visible: input.salary_visible,
      },
      reason: input.close_reason,
    });
    revalidatePath(`/recruitment/vacancies/${input.vacancy_id}`);
    revalidatePath(HUB_PATH);
    return ok(undefined);
  } catch (err) {
    return toActionResult(err);
  }
}

// ---------------------------------------------------------------------------
// Job postings (adverts)
// ---------------------------------------------------------------------------

const jobPostingSchema = z.object({
  vacancy_id: uuidSchema,
  channel: z.enum(["internal", "external", "both", "agency", "referral"]),
  channel_name: optionalText(120),
  advert_title: z.string().trim().min(3, "Enter an advert title").max(150),
  advert_body: z.string().trim().min(20, "Write the advert body").max(8000),
  opens_on: optionalDate,
  closes_on: optionalDate,
  external_url: optionalText(500),
  /** Publish immediately, or leave the advert as an unpublished draft. */
  publish_now: checkbox,
});

export async function createJobPostingAction(
  _prev: ActionResult | undefined,
  formData: FormData,
): Promise<ActionResult> {
  try {
    const ctx = await getAccessContext();
    const input = parseOrThrow(jobPostingSchema, formDataToObject(formData));
    const supabase = await getServerSupabase();

    const { data: vacancy } = await supabase
      .from("vacancies")
      .select("id, company_id, reference, status")
      .eq("id", input.vacancy_id)
      .maybeSingle();
    if (!vacancy) return fail("NOT_FOUND", "Vacancy not found.");
    await requirePermissionInCompany(PERMISSIONS.RECRUITMENT_MANAGE, vacancy.company_id);

    if (
      input.opens_on &&
      input.closes_on &&
      input.closes_on < input.opens_on
    ) {
      return fail("VALIDATION_ERROR", "The advert cannot close before it opens.");
    }

    const postingId = crypto.randomUUID();
    const { error } = await supabase.from("job_postings").insert({
      id: postingId,
      vacancy_id: input.vacancy_id,
      channel: input.channel,
      channel_name: input.channel_name,
      advert_title: input.advert_title,
      advert_body: input.advert_body,
      opens_on: input.opens_on,
      closes_on: input.closes_on,
      external_url: input.external_url,
      is_published: input.publish_now,
      published_at: input.publish_now ? new Date().toISOString() : null,
      published_by: input.publish_now ? ctx.userId : null,
      created_by: ctx.userId,
    });
    if (error) return sqlFail(error);

    await writeAudit({
      action: input.publish_now
        ? "recruitment.job_posting_published"
        : "recruitment.job_posting_created",
      entityType: "job_postings",
      entityId: postingId,
      companyId: vacancy.company_id,
      newValues: {
        vacancy_reference: vacancy.reference,
        channel: input.channel,
        is_published: input.publish_now,
      },
    });
    revalidatePath(`/recruitment/vacancies/${input.vacancy_id}`);
    return ok(undefined);
  } catch (err) {
    return toActionResult(err);
  }
}

export async function publishJobPostingAction(
  postingId: string,
): Promise<ActionResult> {
  try {
    const ctx = await getAccessContext();
    parseOrThrow(uuidSchema, postingId);
    const supabase = await getServerSupabase();

    const { data: posting } = await supabase
      .from("job_postings")
      .select("id, vacancy_id, is_published, channel, advert_title")
      .eq("id", postingId)
      .maybeSingle();
    if (!posting) return fail("NOT_FOUND", "Advert not found.");
    if (posting.is_published) {
      return fail("CONFLICT", "That advert is already published.");
    }

    const { data: vacancy } = await supabase
      .from("vacancies")
      .select("id, company_id, reference, status")
      .eq("id", posting.vacancy_id)
      .maybeSingle();
    if (!vacancy) return fail("NOT_FOUND", "Vacancy not found.");
    await requirePermissionInCompany(PERMISSIONS.RECRUITMENT_MANAGE, vacancy.company_id);
    if (vacancy.status !== "open") {
      return fail(
        "CONFLICT",
        `Only an open vacancy can be advertised (this one is ${vacancy.status}).`,
      );
    }

    const { error } = await supabase
      .from("job_postings")
      .update({
        is_published: true,
        published_at: new Date().toISOString(),
        published_by: ctx.userId,
        updated_by: ctx.userId,
      })
      .eq("id", postingId);
    if (error) return sqlFail(error);

    await writeAudit({
      action: "recruitment.job_posting_published",
      entityType: "job_postings",
      entityId: postingId,
      companyId: vacancy.company_id,
      previousValues: { is_published: false },
      newValues: {
        is_published: true,
        channel: posting.channel,
        vacancy_reference: vacancy.reference,
      },
    });
    revalidatePath(`/recruitment/vacancies/${posting.vacancy_id}`);
    return ok(undefined);
  } catch (err) {
    return toActionResult(err);
  }
}

// ---------------------------------------------------------------------------
// Candidates — confidential personal data
// ---------------------------------------------------------------------------

const candidateSchema = z.object({
  company_id: uuidSchema,
  reference: optionalText(40),
  first_name: z.string().trim().min(1, "Enter the first name").max(100),
  surname: z.string().trim().min(1, "Enter the surname").max(100),
  email: z.preprocess(
    (v) => (v === "" || v === undefined ? null : v),
    z.email({ message: "Enter a valid email address" }).nullable(),
  ),
  phone: optionalText(40),
  nationality: optionalText(60),
  source: z.enum([
    "direct",
    "referral",
    "agency",
    "job_board",
    "internal",
    "walk_in",
    "other",
  ]),
  referred_by_employee_id: optionalUuid,
  current_employer: optionalText(150),
  current_job_title: optionalText(150),
  notice_period: optionalText(60),
  highest_qualification: optionalText(150),
  years_experience: optionalNumber(0, 70),
  linkedin_url: optionalText(300),
  consent_given: checkbox,
  retention_until: optionalDate,
  notes: optionalText(2000),
});

/**
 * Create a candidate. National identity numbers are deliberately not collected
 * here: recruitment does not need them, and the column stays empty until the
 * candidate becomes an employee and the identity record is captured properly.
 */
export async function createCandidateAction(
  _prev: ActionResult<{ candidateId: string }> | undefined,
  formData: FormData,
): Promise<ActionResult<{ candidateId: string }>> {
  try {
    const ctx = await getAccessContext();
    const input = parseOrThrow(candidateSchema, formDataToObject(formData));
    await requirePermissionInCompany(PERMISSIONS.RECRUITMENT_MANAGE, input.company_id);
    const supabase = await getServerSupabase();

    const candidateId = crypto.randomUUID();
    const { error } = await supabase.from("candidates").insert({
      id: candidateId,
      company_id: input.company_id,
      reference: input.reference,
      first_name: input.first_name,
      surname: input.surname,
      email: input.email,
      phone: input.phone,
      nationality: input.nationality,
      source: input.source,
      referred_by_employee_id: input.referred_by_employee_id,
      current_employer: input.current_employer,
      current_job_title: input.current_job_title,
      notice_period: input.notice_period,
      highest_qualification: input.highest_qualification,
      years_experience: input.years_experience,
      linkedin_url: input.linkedin_url,
      consent_given: input.consent_given,
      consent_at: input.consent_given ? new Date().toISOString() : null,
      retention_until: input.retention_until,
      notes: input.notes,
      created_by: ctx.userId,
    });
    if (error) {
      if (error.code === "23505") {
        return fail("CONFLICT", "That candidate reference is already in use.");
      }
      return sqlFail(error);
    }

    // Reference and source only — a candidate's name, contact details and
    // notes stay in the candidate record, which is access-restricted.
    await writeAudit({
      action: "recruitment.candidate_created",
      entityType: "candidates",
      entityId: candidateId,
      companyId: input.company_id,
      newValues: {
        reference: input.reference,
        source: input.source,
        consent_given: input.consent_given,
        retention_until: input.retention_until,
      },
    });
    revalidatePath(CANDIDATES_PATH);
    revalidatePath(HUB_PATH);
    return ok({ candidateId });
  } catch (err) {
    return toActionResult(err);
  }
}

// ---------------------------------------------------------------------------
// Applications and pipeline movement
// ---------------------------------------------------------------------------

const applicationSchema = z.object({
  vacancy_id: uuidSchema,
  candidate_id: uuidSchema,
  reference: optionalText(40),
  stage_id: optionalUuid,
  cover_note: optionalText(2000),
});

export async function createApplicationAction(
  _prev: ActionResult<{ applicationId: string }> | undefined,
  formData: FormData,
): Promise<ActionResult<{ applicationId: string }>> {
  try {
    const ctx = await getAccessContext();
    const input = parseOrThrow(applicationSchema, formDataToObject(formData));
    const supabase = await getServerSupabase();

    const { data: vacancy } = await supabase
      .from("vacancies")
      .select("id, company_id, reference, status")
      .eq("id", input.vacancy_id)
      .maybeSingle();
    if (!vacancy) return fail("NOT_FOUND", "Vacancy not found.");
    await requirePermissionInCompany(PERMISSIONS.RECRUITMENT_MANAGE, vacancy.company_id);
    if (vacancy.status !== "open") {
      return fail(
        "CONFLICT",
        `Applications can only be added to an open vacancy (this one is ${vacancy.status}).`,
      );
    }

    const { data: candidate } = await supabase
      .from("candidates")
      .select("id, company_id, do_not_hire")
      .eq("id", input.candidate_id)
      .maybeSingle();
    if (!candidate) return fail("NOT_FOUND", "Candidate not found.");
    if (candidate.company_id !== vacancy.company_id) {
      return fail("VALIDATION_ERROR", "That candidate belongs to another company.");
    }
    if (candidate.do_not_hire) {
      return fail(
        "CONFLICT",
        "This candidate is flagged do-not-hire and cannot be added to a pipeline.",
      );
    }

    // Default to the first configured stage so an application always enters
    // the pipeline somewhere the board can show it.
    let stageId = input.stage_id;
    if (!stageId) {
      const { data: stages } = await supabase
        .from("recruitment_stages")
        .select("id, stage_order")
        .or(`company_id.eq.${vacancy.company_id},company_id.is.null`)
        .eq("is_archived", false)
        .order("stage_order")
        .limit(1);
      stageId = stages?.[0]?.id ?? null;
    }

    const applicationId = crypto.randomUUID();
    const { error } = await supabase.from("applications").insert({
      id: applicationId,
      company_id: vacancy.company_id,
      vacancy_id: input.vacancy_id,
      candidate_id: input.candidate_id,
      reference: input.reference,
      stage_id: stageId,
      status: "active",
      cover_note: input.cover_note,
      created_by: ctx.userId,
    });
    if (error) {
      if (error.code === "23505") {
        return fail(
          "CONFLICT",
          "That candidate already has an application on this vacancy.",
        );
      }
      return sqlFail(error);
    }

    await writeAudit({
      action: "recruitment.application_created",
      entityType: "applications",
      entityId: applicationId,
      companyId: vacancy.company_id,
      newValues: {
        reference: input.reference,
        vacancy_reference: vacancy.reference,
        stage_id: stageId,
      },
    });
    revalidatePath(`/recruitment/vacancies/${input.vacancy_id}`);
    revalidatePath(CANDIDATES_PATH);
    revalidatePath(HUB_PATH);
    return ok({ applicationId });
  } catch (err) {
    return toActionResult(err);
  }
}

/**
 * Move an application to another pipeline stage. The database appends the
 * movement to application_stage_history by trigger, so nothing is written
 * here beyond the application row; the reviewer's note is kept in the audit
 * entry because the history row itself is immutable and has no note.
 */
export async function moveApplicationStageAction(
  applicationId: string,
  stageId: string,
  note?: string,
): Promise<ActionResult<{ status: string }>> {
  try {
    const ctx = await getAccessContext();
    parseOrThrow(uuidSchema, applicationId);
    parseOrThrow(uuidSchema, stageId);
    const supabase = await getServerSupabase();

    const application = await loadApplicationScope(applicationId);
    if (!application) return fail("NOT_FOUND", "Application not found.");
    await requirePermissionInCompany(
      PERMISSIONS.RECRUITMENT_MANAGE,
      application.company_id,
    );
    if (application.status === "hired") {
      return fail("CONFLICT", "A hired application can no longer be moved.");
    }

    const { data: stage } = await supabase
      .from("recruitment_stages")
      .select("id, name, stage_kind, is_terminal, company_id")
      .eq("id", stageId)
      .maybeSingle();
    if (!stage) return fail("NOT_FOUND", "Pipeline stage not found.");
    if (stage.company_id !== null && stage.company_id !== application.company_id) {
      return fail("VALIDATION_ERROR", "That stage belongs to another company.");
    }

    const trimmedNote = note?.trim() ?? "";
    const rejecting = stage.stage_kind === "rejected";
    if (rejecting && trimmedNote.length < 5) {
      return fail("VALIDATION_ERROR", "Record why this candidate is not being taken forward.");
    }

    const update: {
      stage_id: string;
      updated_by: string;
      status?: string;
      rejection_reason?: string | null;
      rejected_at?: string | null;
      rejected_by?: string | null;
    } = { stage_id: stageId, updated_by: ctx.userId };

    if (rejecting) {
      update.status = "rejected";
      update.rejection_reason = trimmedNote;
      update.rejected_at = new Date().toISOString();
      update.rejected_by = ctx.userId;
    } else if (application.status === "rejected") {
      // Moving a rejected application back into the pipeline reopens it.
      update.status = "active";
      update.rejection_reason = null;
      update.rejected_at = null;
      update.rejected_by = null;
    }

    const { error } = await supabase
      .from("applications")
      .update(update)
      .eq("id", applicationId);
    if (error) return sqlFail(error);

    await writeAudit({
      action: "recruitment.application_stage_moved",
      entityType: "applications",
      entityId: applicationId,
      companyId: application.company_id,
      previousValues: { stage_id: application.stage_id, status: application.status },
      newValues: { stage_id: stageId, stage: stage.name, status: update.status ?? application.status },
      reason: trimmedNote || null,
    });
    revalidatePath(`/recruitment/vacancies/${application.vacancy_id}`);
    revalidatePath(CANDIDATES_PATH);
    revalidatePath(HUB_PATH);
    return ok({ status: update.status ?? application.status });
  } catch (err) {
    return toActionResult(err);
  }
}

// ---------------------------------------------------------------------------
// Screening
// ---------------------------------------------------------------------------

const screeningSchema = z.object({
  application_id: uuidSchema,
  meets_minimum: checkbox,
  score: optionalNumber(0, 100),
  outcome: z.enum(["pending", "shortlisted", "rejected", "hold"]),
  notes: optionalText(2000),
  reject_reason: optionalText(500),
});

export async function recordScreeningAction(
  _prev: ActionResult | undefined,
  formData: FormData,
): Promise<ActionResult> {
  try {
    const ctx = await getAccessContext();
    const input = parseOrThrow(screeningSchema, formDataToObject(formData));
    const supabase = await getServerSupabase();

    const application = await loadApplicationScope(input.application_id);
    if (!application) return fail("NOT_FOUND", "Application not found.");
    await requirePermissionInCompany(
      PERMISSIONS.RECRUITMENT_MANAGE,
      application.company_id,
    );
    if (input.outcome === "rejected" && (input.reject_reason ?? "").length < 5) {
      return fail("VALIDATION_ERROR", "Record why the screening rejected this application.");
    }

    const screeningId = crypto.randomUUID();
    const { error } = await supabase.from("application_screenings").insert({
      id: screeningId,
      application_id: input.application_id,
      screened_by: ctx.userId,
      meets_minimum: input.meets_minimum,
      score: input.score,
      outcome: input.outcome,
      notes: input.notes,
      reject_reason: input.reject_reason,
    });
    if (error) return sqlFail(error);

    // Mirror the recorded score onto the application so the pipeline board
    // can show it without re-reading every screening.
    if (input.score !== null) {
      await supabase
        .from("applications")
        .update({ screening_score: input.score, updated_by: ctx.userId })
        .eq("id", input.application_id);
    }

    await writeAudit({
      action: "recruitment.screening_recorded",
      entityType: "application_screenings",
      entityId: screeningId,
      companyId: application.company_id,
      newValues: {
        outcome: input.outcome,
        meets_minimum: input.meets_minimum,
        score: input.score,
      },
      reason: input.reject_reason,
    });
    revalidatePath(`/recruitment/vacancies/${application.vacancy_id}`);
    return ok(undefined);
  } catch (err) {
    return toActionResult(err);
  }
}

// ---------------------------------------------------------------------------
// Interviews, panels and scorecards
// ---------------------------------------------------------------------------

const interviewSchema = z.object({
  application_id: uuidSchema,
  stage_id: optionalUuid,
  round_number: requiredInt(1, 20),
  interview_type: z.enum([
    "phone",
    "video",
    "panel",
    "technical",
    "competency",
    "final",
    "other",
  ]),
  scheduled_start: localDateTime,
  scheduled_end: z.preprocess(
    (v) => (v === "" || v === undefined ? null : v),
    z.string().trim().min(10).nullable(),
  ),
  location: optionalText(200),
  meeting_link: optionalText(500),
});

export async function scheduleInterviewAction(
  _prev: ActionResult<{ interviewId: string }> | undefined,
  formData: FormData,
): Promise<ActionResult<{ interviewId: string }>> {
  try {
    const ctx = await getAccessContext();
    const input = parseOrThrow(interviewSchema, formDataToObject(formData));
    // A multi-select submits one entry per choice, so it is read from the
    // FormData directly rather than through formDataToObject.
    const panellistIds = formData
      .getAll("panellist_ids")
      .filter((value): value is string => typeof value === "string" && value !== "");
    const supabase = await getServerSupabase();

    const application = await loadApplicationScope(input.application_id);
    if (!application) return fail("NOT_FOUND", "Application not found.");
    await requirePermissionInCompany(
      PERMISSIONS.RECRUITMENT_MANAGE,
      application.company_id,
    );

    const start = toIso(input.scheduled_start);
    const end = input.scheduled_end ? toIso(input.scheduled_end) : null;
    if (Number.isNaN(Date.parse(start))) {
      return fail("VALIDATION_ERROR", "Enter a valid start date and time.");
    }
    if (end && end <= start) {
      return fail("VALIDATION_ERROR", "The interview must end after it starts.");
    }

    const interviewId = crypto.randomUUID();
    const { error } = await supabase.from("interviews").insert({
      id: interviewId,
      application_id: input.application_id,
      stage_id: input.stage_id,
      round_number: input.round_number,
      interview_type: input.interview_type,
      scheduled_start: start,
      scheduled_end: end,
      location: input.location,
      meeting_link: input.meeting_link,
      status: "scheduled",
      created_by: ctx.userId,
    });
    if (error) return sqlFail(error);

    if (panellistIds.length > 0) {
      const { error: panelError } = await supabase.from("interview_panellists").insert(
        panellistIds.map((employeeId, index) => ({
          interview_id: interviewId,
          employee_id: employeeId,
          is_lead: index === 0,
        })),
      );
      // A panel that cannot be recorded leaves an interview nobody owns.
      if (panelError) {
        await supabase.from("interviews").delete().eq("id", interviewId);
        return sqlFail(panelError);
      }
    }

    await writeAudit({
      action: "recruitment.interview_scheduled",
      entityType: "interviews",
      entityId: interviewId,
      companyId: application.company_id,
      newValues: {
        application_reference: application.reference,
        round_number: input.round_number,
        interview_type: input.interview_type,
        scheduled_start: start,
        panellists: panellistIds.length,
      },
    });
    revalidatePath(`/recruitment/vacancies/${application.vacancy_id}`);
    return ok({ interviewId });
  } catch (err) {
    return toActionResult(err);
  }
}

export async function recordInterviewOutcomeAction(
  interviewId: string,
  status: "completed" | "cancelled" | "no_show" | "rescheduled",
  outcome: "proceed" | "reject" | "hold" | null,
  summary?: string,
): Promise<ActionResult> {
  try {
    const ctx = await getAccessContext();
    parseOrThrow(uuidSchema, interviewId);
    const supabase = await getServerSupabase();

    const interview = await loadInterviewScope(interviewId);
    if (!interview) return fail("NOT_FOUND", "Interview not found.");
    const application = await loadApplicationScope(interview.application_id);
    if (!application) return fail("NOT_FOUND", "Application not found.");
    await requirePermissionInCompany(
      PERMISSIONS.RECRUITMENT_MANAGE,
      application.company_id,
    );
    if (status === "completed" && !outcome) {
      return fail("VALIDATION_ERROR", "Record the outcome of a completed interview.");
    }

    const { error } = await supabase
      .from("interviews")
      .update({
        status,
        outcome: status === "completed" ? outcome : null,
        summary: summary?.trim() || null,
        updated_by: ctx.userId,
      })
      .eq("id", interviewId);
    if (error) return sqlFail(error);

    await writeAudit({
      action: "recruitment.interview_outcome_recorded",
      entityType: "interviews",
      entityId: interviewId,
      companyId: application.company_id,
      newValues: { status, outcome: status === "completed" ? outcome : null },
      reason: summary?.trim() ?? null,
    });
    revalidatePath(`/recruitment/vacancies/${application.vacancy_id}`);
    return ok(undefined);
  } catch (err) {
    return toActionResult(err);
  }
}

const scorecardSchema = z.object({
  interview_id: uuidSchema,
  panellist_id: optionalUuid,
  recommendation: z.enum(["strong_yes", "yes", "neutral", "no", "strong_no"]),
  strengths: optionalText(2000),
  concerns: optionalText(2000),
});

/**
 * File one panel member's scorecard. The per-criterion lines are what justify
 * the result: the database recomputes the weighted score (and the interview's
 * overall score) from them by trigger, so nothing is calculated here.
 */
export async function submitScorecardAction(
  _prev: ActionResult | undefined,
  formData: FormData,
): Promise<ActionResult> {
  try {
    const ctx = await getAccessContext();
    const fields = formDataToObject(formData);
    const input = parseOrThrow(scorecardSchema, fields);
    const supabase = await getServerSupabase();

    // One "score_<criterion id>" field per criterion, with an optional
    // matching "comment_<criterion id>".
    const lines: { criterion_id: string; score: number; comment: string | null }[] = [];
    for (const [key, value] of Object.entries(fields)) {
      if (!key.startsWith("score_") || value === "") continue;
      const criterionId = key.slice("score_".length);
      const score = Number(value);
      if (!Number.isFinite(score)) {
        return fail("VALIDATION_ERROR", "Every score must be a number.");
      }
      lines.push({
        criterion_id: parseOrThrow(uuidSchema, criterionId),
        score,
        comment: fields[`comment_${criterionId}`]?.trim() || null,
      });
    }
    if (lines.length === 0) {
      return fail("VALIDATION_ERROR", "Score at least one criterion.");
    }

    const interview = await loadInterviewScope(input.interview_id);
    if (!interview) return fail("NOT_FOUND", "Interview not found.");
    const application = await loadApplicationScope(interview.application_id);
    if (!application) return fail("NOT_FOUND", "Application not found.");
    await requirePermissionInCompany(
      PERMISSIONS.RECRUITMENT_MANAGE,
      application.company_id,
    );

    const scorecardId = crypto.randomUUID();
    const { error } = await supabase.from("interview_scorecards").insert({
      id: scorecardId,
      interview_id: input.interview_id,
      panellist_id: input.panellist_id,
      submitted_by: ctx.userId,
      recommendation: input.recommendation,
      strengths: input.strengths,
      concerns: input.concerns,
    });
    if (error) {
      if (error.code === "23505") {
        return fail("CONFLICT", "That panel member has already filed a scorecard.");
      }
      return sqlFail(error);
    }

    const { error: scoreError } = await supabase.from("interview_scores").insert(
      lines.map((line) => ({
        scorecard_id: scorecardId,
        criterion_id: line.criterion_id,
        score: line.score,
        comment: line.comment,
      })),
    );
    if (scoreError) {
      // A scorecard with no lines asserts a result it cannot explain; remove
      // it rather than leave one behind (a rejected score is out of range).
      await supabase.from("interview_scorecards").delete().eq("id", scorecardId);
      return sqlFail(scoreError);
    }

    if (input.panellist_id) {
      await supabase
        .from("interview_panellists")
        .update({ has_submitted: true })
        .eq("id", input.panellist_id);
    }

    await writeAudit({
      action: "recruitment.scorecard_submitted",
      entityType: "interview_scorecards",
      entityId: scorecardId,
      companyId: application.company_id,
      newValues: {
        interview_id: input.interview_id,
        recommendation: input.recommendation,
        criteria_scored: lines.length,
      },
    });
    revalidatePath(`/recruitment/vacancies/${application.vacancy_id}`);
    return ok(undefined);
  } catch (err) {
    return toActionResult(err);
  }
}

// ---------------------------------------------------------------------------
// Background and reference checks
// ---------------------------------------------------------------------------

const CHECK_COMPLETED_STATUSES = ["clear", "flagged", "failed", "waived"];

const backgroundCheckSchema = z.object({
  application_id: uuidSchema,
  /** Present when an existing check is being brought up to date. */
  check_id: optionalUuid,
  check_type: z.enum([
    "reference",
    "qualification",
    "criminal",
    "credit",
    "medical",
    "identity",
    "employment_history",
    "other",
  ]),
  provider: optionalText(150),
  status: z.enum([
    "pending",
    "in_progress",
    "clear",
    "flagged",
    "failed",
    "waived",
  ]),
  outcome_note: optionalText(1000),
});

export async function recordBackgroundCheckAction(
  _prev: ActionResult | undefined,
  formData: FormData,
): Promise<ActionResult> {
  try {
    const ctx = await getAccessContext();
    const input = parseOrThrow(backgroundCheckSchema, formDataToObject(formData));
    const supabase = await getServerSupabase();

    const application = await loadApplicationScope(input.application_id);
    if (!application) return fail("NOT_FOUND", "Application not found.");
    await requirePermissionInCompany(
      PERMISSIONS.RECRUITMENT_MANAGE,
      application.company_id,
    );
    if (
      (input.status === "flagged" || input.status === "failed") &&
      (input.outcome_note ?? "").length < 5
    ) {
      return fail("VALIDATION_ERROR", "An adverse check result must be explained.");
    }

    const now = new Date().toISOString();
    const completed = CHECK_COMPLETED_STATUSES.includes(input.status);
    const checkId = input.check_id ?? crypto.randomUUID();

    const { error } = input.check_id
      ? await supabase
          .from("background_checks")
          .update({
            provider: input.provider,
            status: input.status,
            outcome_note: input.outcome_note,
            completed_at: completed ? now : null,
            recorded_by: ctx.userId,
          })
          .eq("id", input.check_id)
          .eq("application_id", input.application_id)
      : await supabase.from("background_checks").insert({
          id: checkId,
          application_id: input.application_id,
          check_type: input.check_type,
          provider: input.provider,
          status: input.status,
          outcome_note: input.outcome_note,
          requested_at: now,
          completed_at: completed ? now : null,
          recorded_by: ctx.userId,
        });
    if (error) return sqlFail(error);

    await writeAudit({
      action: input.check_id
        ? "recruitment.background_check_updated"
        : "recruitment.background_check_recorded",
      entityType: "background_checks",
      entityId: checkId,
      companyId: application.company_id,
      newValues: {
        check_type: input.check_type,
        status: input.status,
        provider: input.provider,
      },
      reason: input.outcome_note,
    });
    revalidatePath(`/recruitment/vacancies/${application.vacancy_id}`);
    return ok(undefined);
  } catch (err) {
    return toActionResult(err);
  }
}

// ---------------------------------------------------------------------------
// Offers
// ---------------------------------------------------------------------------

const offerSchema = z.object({
  application_id: uuidSchema,
  reference: referenceField,
  job_title: z.string().trim().min(2, "Enter the job title").max(150),
  position_id: optionalUuid,
  grade_id: optionalUuid,
  department_id: optionalUuid,
  branch_id: optionalUuid,
  employment_type: z.enum(EMPLOYMENT_TYPES),
  basic_salary: optionalNumber(0, 100_000_000),
  currency_code: optionalCurrency,
  pay_frequency: optionalText(30),
  probation_months: optionalInt(0, 24),
  proposed_start_date: optionalDate,
  contract_end_date: optionalDate,
  expires_on: optionalDate,
  benefits_summary: optionalText(2000),
  conditions: optionalText(2000),
  /** Send straight for approval, or keep the offer as an editable draft. */
  submit_for_approval: checkbox,
});

/**
 * Raise an offer against an application. Only one live offer may exist per
 * application; the preparer is recorded so the database can refuse an
 * approval by the same person.
 */
export async function createOfferAction(
  _prev: ActionResult<{ offerId: string }> | undefined,
  formData: FormData,
): Promise<ActionResult<{ offerId: string }>> {
  try {
    const ctx = await getAccessContext();
    const input = parseOrThrow(offerSchema, formDataToObject(formData));
    const supabase = await getServerSupabase();

    const application = await loadApplicationScope(input.application_id);
    if (!application) return fail("NOT_FOUND", "Application not found.");
    await requirePermissionInCompany(
      PERMISSIONS.RECRUITMENT_MANAGE,
      application.company_id,
    );
    if (application.status === "hired") {
      return fail("CONFLICT", "That application has already been converted to an employee.");
    }
    if (
      input.contract_end_date &&
      input.proposed_start_date &&
      input.contract_end_date < input.proposed_start_date
    ) {
      return fail("VALIDATION_ERROR", "The contract cannot end before it starts.");
    }

    const { data: existing } = await supabase
      .from("job_offers")
      .select("id, version, status")
      .eq("application_id", input.application_id)
      .order("version", { ascending: false });
    const versions = existing ?? [];
    const nextVersion = (versions[0]?.version ?? 0) + 1;

    const offerId = crypto.randomUUID();
    const { error } = await supabase.from("job_offers").insert({
      id: offerId,
      company_id: application.company_id,
      application_id: input.application_id,
      reference: input.reference,
      version: nextVersion,
      job_title: input.job_title,
      position_id: input.position_id,
      grade_id: input.grade_id,
      department_id: input.department_id,
      branch_id: input.branch_id,
      employment_type: input.employment_type,
      basic_salary: input.basic_salary,
      currency_code: input.currency_code,
      pay_frequency: input.pay_frequency,
      probation_months: input.probation_months,
      proposed_start_date: input.proposed_start_date,
      contract_end_date: input.contract_end_date,
      expires_on: input.expires_on,
      benefits_summary: input.benefits_summary,
      conditions: input.conditions,
      status: input.submit_for_approval ? "pending_approval" : "draft",
      prepared_by: ctx.userId,
      created_by: ctx.userId,
    });
    if (error) {
      if (error.code === "23505") {
        return fail(
          "CONFLICT",
          "This application already has a live offer, or that reference is taken. Withdraw the live offer before raising another.",
        );
      }
      return sqlFail(error);
    }

    // Salary figures stay in the offer record: the audit trail carries the
    // terms that identify the offer, not the pay amount.
    await writeAudit({
      action: "recruitment.offer_created",
      entityType: "job_offers",
      entityId: offerId,
      companyId: application.company_id,
      newValues: {
        reference: input.reference,
        version: nextVersion,
        job_title: input.job_title,
        status: input.submit_for_approval ? "pending_approval" : "draft",
        proposed_start_date: input.proposed_start_date,
      },
    });
    revalidatePath(`/recruitment/vacancies/${application.vacancy_id}`);
    revalidatePath(HUB_PATH);
    return ok({ offerId });
  } catch (err) {
    return toActionResult(err);
  }
}

/**
 * Move an offer through its lifecycle. Approval and withdrawal need the
 * approval permission — matching the database, which also refuses an approval
 * by the person who prepared the offer.
 */
export async function decideJobOfferAction(
  offerId: string,
  action: "approve" | "reject" | "issue" | "accept" | "decline" | "withdraw",
  note?: string,
): Promise<ActionResult<{ status: string }>> {
  try {
    await getAccessContext();
    parseOrThrow(uuidSchema, offerId);
    const supabase = await getServerSupabase();

    const { data: offer } = await supabase
      .from("job_offers")
      .select("id, company_id, application_id, reference, status, version")
      .eq("id", offerId)
      .maybeSingle();
    if (!offer) return fail("NOT_FOUND", "Offer not found.");

    const needsApproval = action === "approve" || action === "reject" || action === "withdraw";
    await requirePermissionInCompany(
      needsApproval ? PERMISSIONS.RECRUITMENT_APPROVE : PERMISSIONS.RECRUITMENT_MANAGE,
      offer.company_id,
    );
    if (action === "reject" && (!note || note.trim().length < 5)) {
      return fail("VALIDATION_ERROR", "A rejection must record a reason.");
    }
    if (action === "decline" && (!note || note.trim().length < 5)) {
      return fail("VALIDATION_ERROR", "Record why the candidate declined.");
    }

    const { data, error } = await supabase.rpc("decide_job_offer", {
      p_offer: offerId,
      p_action: action,
      p_note: note?.trim() || undefined,
    });
    if (error) return sqlFail(error);

    const application = await loadApplicationScope(offer.application_id);
    await writeAudit({
      action: "recruitment.offer_decided",
      entityType: "job_offers",
      entityId: offerId,
      companyId: offer.company_id,
      previousValues: { status: offer.status },
      newValues: { status: data ?? action, reference: offer.reference, decision: action },
      reason: note?.trim() ?? null,
    });
    if (application) {
      revalidatePath(`/recruitment/vacancies/${application.vacancy_id}`);
    }
    revalidatePath(HUB_PATH);
    return ok({ status: data ?? action });
  } catch (err) {
    return toActionResult(err);
  }
}

// ---------------------------------------------------------------------------
// Conversion to an employee record
// ---------------------------------------------------------------------------

/**
 * Turn an accepted offer into a draft employee record. The database performs
 * the conversion in one transaction — creating the employee, filling the
 * vacancy and linking the candidate. It also insists on the employee
 * management permission, because the result is an employee record; both
 * permissions are checked here so the refusal is the same on either side.
 */
export async function convertCandidateAction(
  applicationId: string,
): Promise<ActionResult<{ employeeId: string }>> {
  try {
    await getAccessContext();
    parseOrThrow(uuidSchema, applicationId);
    const supabase = await getServerSupabase();

    const application = await loadApplicationScope(applicationId);
    if (!application) return fail("NOT_FOUND", "Application not found.");
    await requirePermissionInCompany(
      PERMISSIONS.RECRUITMENT_MANAGE,
      application.company_id,
    );
    await requirePermissionInCompany(
      PERMISSIONS.EMPLOYEES_MANAGE,
      application.company_id,
    );

    const { data, error } = await supabase.rpc("convert_candidate_to_employee", {
      p_application: applicationId,
    });
    if (error) return sqlFail(error);
    if (!data) return fail("INTERNAL_ERROR", "The conversion returned no employee record.");

    await writeAudit({
      action: "recruitment.candidate_converted",
      entityType: "applications",
      entityId: applicationId,
      companyId: application.company_id,
      previousValues: { status: application.status },
      newValues: { status: "hired", employee_id: data, vacancy_id: application.vacancy_id },
    });
    revalidatePath(`/recruitment/vacancies/${application.vacancy_id}`);
    revalidatePath(CANDIDATES_PATH);
    revalidatePath(HUB_PATH);
    revalidatePath("/employees");
    return ok({ employeeId: data });
  } catch (err) {
    return toActionResult(err);
  }
}
