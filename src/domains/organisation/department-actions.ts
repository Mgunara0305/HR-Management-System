"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";

import { getServerSupabase } from "@/lib/database/server";
import { requirePermissionInCompany } from "@/lib/permissions";
import { PERMISSIONS } from "@/lib/permissions/keys";
import { writeAudit } from "@/lib/audit";
import {
  fail,
  ok,
  toActionResult,
  type ActionResult,
} from "@/lib/errors";
import {
  codeSchema,
  formDataToObject,
  nameSchema,
  parseOrThrow,
  uuidSchema,
} from "@/lib/validation";

const PAGE_PATH = "/organisation/departments";

type Supabase = Awaited<ReturnType<typeof getServerSupabase>>;

/** Optional foreign key posted by a <select>: empty string means "none". */
const optionalUuid = z.preprocess(
  (v) => (v === "" || v === undefined ? null : v),
  uuidSchema.nullable(),
);

const departmentSchema = z.object({
  company_id: uuidSchema,
  code: codeSchema,
  name: nameSchema,
  branch_id: optionalUuid,
  division_id: optionalUuid,
  parent_department_id: optionalUuid,
});

const departmentUpdateSchema = departmentSchema
  .omit({ company_id: true })
  .extend({ id: uuidSchema });

const divisionSchema = z.object({
  company_id: uuidSchema,
  code: codeSchema,
  name: nameSchema,
});

const divisionUpdateSchema = divisionSchema
  .omit({ company_id: true })
  .extend({ id: uuidSchema });

const teamSchema = z.object({
  company_id: uuidSchema,
  code: codeSchema,
  name: nameSchema,
  department_id: z
    .string()
    .min(1, "Department is required")
    .pipe(uuidSchema),
});

const teamUpdateSchema = teamSchema
  .omit({ company_id: true })
  .extend({ id: uuidSchema });

const costCentreSchema = z.object({
  company_id: uuidSchema,
  code: codeSchema,
  name: nameSchema,
});

const costCentreUpdateSchema = costCentreSchema
  .omit({ company_id: true })
  .extend({ id: uuidSchema });

// Cross-company reference checks ------------------------------------------

async function branchBelongsToCompany(
  supabase: Supabase,
  branchId: string,
  companyId: string,
): Promise<boolean> {
  const { data } = await supabase
    .from("branches")
    .select("company_id")
    .eq("id", branchId)
    .single();
  return !!data && data.company_id === companyId;
}

async function divisionBelongsToCompany(
  supabase: Supabase,
  divisionId: string,
  companyId: string,
): Promise<boolean> {
  const { data } = await supabase
    .from("divisions")
    .select("company_id")
    .eq("id", divisionId)
    .single();
  return !!data && data.company_id === companyId;
}

async function departmentBelongsToCompany(
  supabase: Supabase,
  departmentId: string,
  companyId: string,
): Promise<boolean> {
  const { data } = await supabase
    .from("departments")
    .select("company_id")
    .eq("id", departmentId)
    .single();
  return !!data && data.company_id === companyId;
}

/**
 * Validate the optional foreign keys on a department payload against the
 * owning company. Returns a failure ActionResult or null when all valid.
 */
async function checkDepartmentReferences(
  supabase: Supabase,
  companyId: string,
  input: {
    branch_id: string | null;
    division_id: string | null;
    parent_department_id: string | null;
  },
): Promise<ActionResult | null> {
  const fieldErrors: Record<string, string[]> = {};
  if (
    input.branch_id &&
    !(await branchBelongsToCompany(supabase, input.branch_id, companyId))
  ) {
    fieldErrors.branch_id = ["Choose a branch in the active company"];
  }
  if (
    input.division_id &&
    !(await divisionBelongsToCompany(supabase, input.division_id, companyId))
  ) {
    fieldErrors.division_id = ["Choose a division in the active company"];
  }
  if (
    input.parent_department_id &&
    !(await departmentBelongsToCompany(
      supabase,
      input.parent_department_id,
      companyId,
    ))
  ) {
    fieldErrors.parent_department_id = [
      "Choose a department in the active company",
    ];
  }
  if (Object.keys(fieldErrors).length > 0) {
    return fail(
      "VALIDATION_ERROR",
      "Please correct the highlighted fields.",
      fieldErrors,
    );
  }
  return null;
}

// Departments --------------------------------------------------------------

export async function createDepartmentAction(
  _prev: ActionResult | undefined,
  formData: FormData,
): Promise<ActionResult> {
  try {
    const input = parseOrThrow(departmentSchema, formDataToObject(formData));
    await requirePermissionInCompany(
      PERMISSIONS.ORGANISATION_MANAGE,
      input.company_id,
    );
    const supabase = await getServerSupabase();

    const referenceError = await checkDepartmentReferences(
      supabase,
      input.company_id,
      input,
    );
    if (referenceError) return referenceError;

    const { data, error } = await supabase
      .from("departments")
      .insert({
        company_id: input.company_id,
        code: input.code.toUpperCase(),
        name: input.name,
        branch_id: input.branch_id,
        division_id: input.division_id,
        parent_department_id: input.parent_department_id,
      })
      .select("id")
      .single();

    if (error || !data) {
      if (error?.code === "23505") {
        return fail(
          "CONFLICT",
          "A department with that code already exists in this company.",
        );
      }
      return fail("INTERNAL_ERROR", "Could not create the department.");
    }

    await writeAudit({
      action: "department.created",
      entityType: "departments",
      entityId: data.id,
      companyId: input.company_id,
      newValues: { code: input.code.toUpperCase(), name: input.name },
    });

    revalidatePath(PAGE_PATH);
    return ok(undefined);
  } catch (err) {
    return toActionResult(err);
  }
}

export async function updateDepartmentAction(
  _prev: ActionResult | undefined,
  formData: FormData,
): Promise<ActionResult> {
  try {
    const input = parseOrThrow(
      departmentUpdateSchema,
      formDataToObject(formData),
    );
    if (input.parent_department_id === input.id) {
      return fail("VALIDATION_ERROR", "Please correct the highlighted fields.", {
        parent_department_id: ["A department cannot be its own parent"],
      });
    }
    const supabase = await getServerSupabase();

    const { data: before } = await supabase
      .from("departments")
      .select("company_id, code, name, branch_id, division_id, parent_department_id")
      .eq("id", input.id)
      .single();
    if (!before) return fail("NOT_FOUND", "Department not found.");

    await requirePermissionInCompany(
      PERMISSIONS.ORGANISATION_MANAGE,
      before.company_id,
    );

    const referenceError = await checkDepartmentReferences(
      supabase,
      before.company_id,
      input,
    );
    if (referenceError) return referenceError;

    const { error } = await supabase
      .from("departments")
      .update({
        code: input.code.toUpperCase(),
        name: input.name,
        branch_id: input.branch_id,
        division_id: input.division_id,
        parent_department_id: input.parent_department_id,
      })
      .eq("id", input.id);

    if (error) {
      if (error.code === "23505") {
        return fail(
          "CONFLICT",
          "A department with that code already exists in this company.",
        );
      }
      return fail("INTERNAL_ERROR", "Could not update the department.");
    }

    await writeAudit({
      action: "department.updated",
      entityType: "departments",
      entityId: input.id,
      companyId: before.company_id,
      previousValues: before,
      newValues: { code: input.code.toUpperCase(), name: input.name },
    });

    revalidatePath(PAGE_PATH);
    return ok(undefined);
  } catch (err) {
    return toActionResult(err);
  }
}

export async function archiveDepartmentAction(
  departmentId: string,
  archive: boolean,
): Promise<ActionResult> {
  try {
    const id = parseOrThrow(uuidSchema, departmentId);
    const supabase = await getServerSupabase();

    const { data: department } = await supabase
      .from("departments")
      .select("company_id, code, name")
      .eq("id", id)
      .single();
    if (!department) return fail("NOT_FOUND", "Department not found.");

    await requirePermissionInCompany(
      PERMISSIONS.ORGANISATION_MANAGE,
      department.company_id,
    );

    const { error } = await supabase
      .from("departments")
      .update({ is_archived: archive })
      .eq("id", id);
    if (error) return fail("INTERNAL_ERROR", "Could not update the department.");

    await writeAudit({
      action: archive ? "department.archived" : "department.restored",
      entityType: "departments",
      entityId: id,
      companyId: department.company_id,
      newValues: { code: department.code, name: department.name },
    });

    revalidatePath(PAGE_PATH);
    return ok(undefined);
  } catch (err) {
    return toActionResult(err);
  }
}

// Divisions ------------------------------------------------------------------

export async function createDivisionAction(
  _prev: ActionResult | undefined,
  formData: FormData,
): Promise<ActionResult> {
  try {
    const input = parseOrThrow(divisionSchema, formDataToObject(formData));
    await requirePermissionInCompany(
      PERMISSIONS.ORGANISATION_MANAGE,
      input.company_id,
    );
    const supabase = await getServerSupabase();

    const { data, error } = await supabase
      .from("divisions")
      .insert({
        company_id: input.company_id,
        code: input.code.toUpperCase(),
        name: input.name,
      })
      .select("id")
      .single();

    if (error || !data) {
      if (error?.code === "23505") {
        return fail(
          "CONFLICT",
          "A division with that code already exists in this company.",
        );
      }
      return fail("INTERNAL_ERROR", "Could not create the division.");
    }

    await writeAudit({
      action: "division.created",
      entityType: "divisions",
      entityId: data.id,
      companyId: input.company_id,
      newValues: { code: input.code.toUpperCase(), name: input.name },
    });

    revalidatePath(PAGE_PATH);
    return ok(undefined);
  } catch (err) {
    return toActionResult(err);
  }
}

export async function updateDivisionAction(
  _prev: ActionResult | undefined,
  formData: FormData,
): Promise<ActionResult> {
  try {
    const input = parseOrThrow(divisionUpdateSchema, formDataToObject(formData));
    const supabase = await getServerSupabase();

    const { data: before } = await supabase
      .from("divisions")
      .select("company_id, code, name")
      .eq("id", input.id)
      .single();
    if (!before) return fail("NOT_FOUND", "Division not found.");

    await requirePermissionInCompany(
      PERMISSIONS.ORGANISATION_MANAGE,
      before.company_id,
    );

    const { error } = await supabase
      .from("divisions")
      .update({
        code: input.code.toUpperCase(),
        name: input.name,
      })
      .eq("id", input.id);

    if (error) {
      if (error.code === "23505") {
        return fail(
          "CONFLICT",
          "A division with that code already exists in this company.",
        );
      }
      return fail("INTERNAL_ERROR", "Could not update the division.");
    }

    await writeAudit({
      action: "division.updated",
      entityType: "divisions",
      entityId: input.id,
      companyId: before.company_id,
      previousValues: before,
      newValues: { code: input.code.toUpperCase(), name: input.name },
    });

    revalidatePath(PAGE_PATH);
    return ok(undefined);
  } catch (err) {
    return toActionResult(err);
  }
}

export async function archiveDivisionAction(
  divisionId: string,
  archive: boolean,
): Promise<ActionResult> {
  try {
    const id = parseOrThrow(uuidSchema, divisionId);
    const supabase = await getServerSupabase();

    const { data: division } = await supabase
      .from("divisions")
      .select("company_id, code, name")
      .eq("id", id)
      .single();
    if (!division) return fail("NOT_FOUND", "Division not found.");

    await requirePermissionInCompany(
      PERMISSIONS.ORGANISATION_MANAGE,
      division.company_id,
    );

    const { error } = await supabase
      .from("divisions")
      .update({ is_archived: archive })
      .eq("id", id);
    if (error) return fail("INTERNAL_ERROR", "Could not update the division.");

    await writeAudit({
      action: archive ? "division.archived" : "division.restored",
      entityType: "divisions",
      entityId: id,
      companyId: division.company_id,
      newValues: { code: division.code, name: division.name },
    });

    revalidatePath(PAGE_PATH);
    return ok(undefined);
  } catch (err) {
    return toActionResult(err);
  }
}

// Teams ----------------------------------------------------------------------

export async function createTeamAction(
  _prev: ActionResult | undefined,
  formData: FormData,
): Promise<ActionResult> {
  try {
    const input = parseOrThrow(teamSchema, formDataToObject(formData));
    await requirePermissionInCompany(
      PERMISSIONS.ORGANISATION_MANAGE,
      input.company_id,
    );
    const supabase = await getServerSupabase();

    if (
      !(await departmentBelongsToCompany(
        supabase,
        input.department_id,
        input.company_id,
      ))
    ) {
      return fail("VALIDATION_ERROR", "Please correct the highlighted fields.", {
        department_id: ["Choose a department in the active company"],
      });
    }

    const { data, error } = await supabase
      .from("teams")
      .insert({
        company_id: input.company_id,
        department_id: input.department_id,
        code: input.code.toUpperCase(),
        name: input.name,
      })
      .select("id")
      .single();

    if (error || !data) {
      if (error?.code === "23505") {
        return fail(
          "CONFLICT",
          "A team with that code already exists in this company.",
        );
      }
      return fail("INTERNAL_ERROR", "Could not create the team.");
    }

    await writeAudit({
      action: "team.created",
      entityType: "teams",
      entityId: data.id,
      companyId: input.company_id,
      newValues: { code: input.code.toUpperCase(), name: input.name },
    });

    revalidatePath(PAGE_PATH);
    return ok(undefined);
  } catch (err) {
    return toActionResult(err);
  }
}

export async function updateTeamAction(
  _prev: ActionResult | undefined,
  formData: FormData,
): Promise<ActionResult> {
  try {
    const input = parseOrThrow(teamUpdateSchema, formDataToObject(formData));
    const supabase = await getServerSupabase();

    const { data: before } = await supabase
      .from("teams")
      .select("company_id, code, name, department_id")
      .eq("id", input.id)
      .single();
    if (!before) return fail("NOT_FOUND", "Team not found.");

    await requirePermissionInCompany(
      PERMISSIONS.ORGANISATION_MANAGE,
      before.company_id,
    );

    if (
      !(await departmentBelongsToCompany(
        supabase,
        input.department_id,
        before.company_id,
      ))
    ) {
      return fail("VALIDATION_ERROR", "Please correct the highlighted fields.", {
        department_id: ["Choose a department in the active company"],
      });
    }

    const { error } = await supabase
      .from("teams")
      .update({
        department_id: input.department_id,
        code: input.code.toUpperCase(),
        name: input.name,
      })
      .eq("id", input.id);

    if (error) {
      if (error.code === "23505") {
        return fail(
          "CONFLICT",
          "A team with that code already exists in this company.",
        );
      }
      return fail("INTERNAL_ERROR", "Could not update the team.");
    }

    await writeAudit({
      action: "team.updated",
      entityType: "teams",
      entityId: input.id,
      companyId: before.company_id,
      previousValues: before,
      newValues: { code: input.code.toUpperCase(), name: input.name },
    });

    revalidatePath(PAGE_PATH);
    return ok(undefined);
  } catch (err) {
    return toActionResult(err);
  }
}

export async function archiveTeamAction(
  teamId: string,
  archive: boolean,
): Promise<ActionResult> {
  try {
    const id = parseOrThrow(uuidSchema, teamId);
    const supabase = await getServerSupabase();

    const { data: team } = await supabase
      .from("teams")
      .select("company_id, code, name")
      .eq("id", id)
      .single();
    if (!team) return fail("NOT_FOUND", "Team not found.");

    await requirePermissionInCompany(
      PERMISSIONS.ORGANISATION_MANAGE,
      team.company_id,
    );

    const { error } = await supabase
      .from("teams")
      .update({ is_archived: archive })
      .eq("id", id);
    if (error) return fail("INTERNAL_ERROR", "Could not update the team.");

    await writeAudit({
      action: archive ? "team.archived" : "team.restored",
      entityType: "teams",
      entityId: id,
      companyId: team.company_id,
      newValues: { code: team.code, name: team.name },
    });

    revalidatePath(PAGE_PATH);
    return ok(undefined);
  } catch (err) {
    return toActionResult(err);
  }
}

// Cost centres -----------------------------------------------------------------

export async function createCostCentreAction(
  _prev: ActionResult | undefined,
  formData: FormData,
): Promise<ActionResult> {
  try {
    const input = parseOrThrow(costCentreSchema, formDataToObject(formData));
    await requirePermissionInCompany(
      PERMISSIONS.ORGANISATION_MANAGE,
      input.company_id,
    );
    const supabase = await getServerSupabase();

    const { data, error } = await supabase
      .from("cost_centres")
      .insert({
        company_id: input.company_id,
        code: input.code.toUpperCase(),
        name: input.name,
      })
      .select("id")
      .single();

    if (error || !data) {
      if (error?.code === "23505") {
        return fail(
          "CONFLICT",
          "A cost centre with that code already exists in this company.",
        );
      }
      return fail("INTERNAL_ERROR", "Could not create the cost centre.");
    }

    await writeAudit({
      action: "cost_centre.created",
      entityType: "cost_centres",
      entityId: data.id,
      companyId: input.company_id,
      newValues: { code: input.code.toUpperCase(), name: input.name },
    });

    revalidatePath(PAGE_PATH);
    return ok(undefined);
  } catch (err) {
    return toActionResult(err);
  }
}

export async function updateCostCentreAction(
  _prev: ActionResult | undefined,
  formData: FormData,
): Promise<ActionResult> {
  try {
    const input = parseOrThrow(
      costCentreUpdateSchema,
      formDataToObject(formData),
    );
    const supabase = await getServerSupabase();

    const { data: before } = await supabase
      .from("cost_centres")
      .select("company_id, code, name")
      .eq("id", input.id)
      .single();
    if (!before) return fail("NOT_FOUND", "Cost centre not found.");

    await requirePermissionInCompany(
      PERMISSIONS.ORGANISATION_MANAGE,
      before.company_id,
    );

    const { error } = await supabase
      .from("cost_centres")
      .update({
        code: input.code.toUpperCase(),
        name: input.name,
      })
      .eq("id", input.id);

    if (error) {
      if (error.code === "23505") {
        return fail(
          "CONFLICT",
          "A cost centre with that code already exists in this company.",
        );
      }
      return fail("INTERNAL_ERROR", "Could not update the cost centre.");
    }

    await writeAudit({
      action: "cost_centre.updated",
      entityType: "cost_centres",
      entityId: input.id,
      companyId: before.company_id,
      previousValues: before,
      newValues: { code: input.code.toUpperCase(), name: input.name },
    });

    revalidatePath(PAGE_PATH);
    return ok(undefined);
  } catch (err) {
    return toActionResult(err);
  }
}

export async function archiveCostCentreAction(
  costCentreId: string,
  archive: boolean,
): Promise<ActionResult> {
  try {
    const id = parseOrThrow(uuidSchema, costCentreId);
    const supabase = await getServerSupabase();

    const { data: costCentre } = await supabase
      .from("cost_centres")
      .select("company_id, code, name")
      .eq("id", id)
      .single();
    if (!costCentre) return fail("NOT_FOUND", "Cost centre not found.");

    await requirePermissionInCompany(
      PERMISSIONS.ORGANISATION_MANAGE,
      costCentre.company_id,
    );

    const { error } = await supabase
      .from("cost_centres")
      .update({ is_archived: archive })
      .eq("id", id);
    if (error) return fail("INTERNAL_ERROR", "Could not update the cost centre.");

    await writeAudit({
      action: archive ? "cost_centre.archived" : "cost_centre.restored",
      entityType: "cost_centres",
      entityId: id,
      companyId: costCentre.company_id,
      newValues: { code: costCentre.code, name: costCentre.name },
    });

    revalidatePath(PAGE_PATH);
    return ok(undefined);
  } catch (err) {
    return toActionResult(err);
  }
}
