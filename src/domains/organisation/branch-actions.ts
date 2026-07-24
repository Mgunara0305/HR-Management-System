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
  emailSchema,
  formDataToObject,
  nameSchema,
  optionalTrimmed,
  parseOrThrow,
  uuidSchema,
} from "@/lib/validation";

const PAGE_PATH = "/organisation/branches";

type Supabase = Awaited<ReturnType<typeof getServerSupabase>>;

/** Optional foreign key posted by a <select>: empty string means "none". */
const optionalUuid = z.preprocess(
  (v) => (v === "" || v === undefined ? null : v),
  uuidSchema.nullable(),
);

const locationKindSchema = z.enum(
  ["office", "worksite", "warehouse", "retail", "remote", "other"],
  { message: "Choose a location kind" },
);

const locationSchema = z.object({
  company_id: uuidSchema,
  code: codeSchema,
  name: nameSchema,
  kind: locationKindSchema,
  city: optionalTrimmed,
  address: optionalTrimmed,
});

const locationUpdateSchema = locationSchema
  .omit({ company_id: true })
  .extend({ id: uuidSchema });

const branchSchema = z.object({
  company_id: uuidSchema,
  code: codeSchema,
  name: nameSchema,
  location_id: optionalUuid,
  phone: optionalTrimmed,
  email: emailSchema
    .nullable()
    .or(z.literal("").transform(() => null))
    .optional(),
});

const branchUpdateSchema = branchSchema
  .omit({ company_id: true })
  .extend({ id: uuidSchema });

/** True when the location exists and belongs to the given company. */
async function locationBelongsToCompany(
  supabase: Supabase,
  locationId: string,
  companyId: string,
): Promise<boolean> {
  const { data } = await supabase
    .from("locations")
    .select("company_id")
    .eq("id", locationId)
    .single();
  return !!data && data.company_id === companyId;
}

// Locations --------------------------------------------------------------

export async function createLocationAction(
  _prev: ActionResult | undefined,
  formData: FormData,
): Promise<ActionResult> {
  try {
    const input = parseOrThrow(locationSchema, formDataToObject(formData));
    await requirePermissionInCompany(
      PERMISSIONS.ORGANISATION_MANAGE,
      input.company_id,
    );
    const supabase = await getServerSupabase();

    const { data, error } = await supabase
      .from("locations")
      .insert({
        company_id: input.company_id,
        code: input.code.toUpperCase(),
        name: input.name,
        kind: input.kind,
        city: input.city ?? null,
        address: input.address ?? null,
      })
      .select("id")
      .single();

    if (error || !data) {
      if (error?.code === "23505") {
        return fail(
          "CONFLICT",
          "A location with that code already exists in this company.",
        );
      }
      return fail("INTERNAL_ERROR", "Could not create the location.");
    }

    await writeAudit({
      action: "location.created",
      entityType: "locations",
      entityId: data.id,
      companyId: input.company_id,
      newValues: {
        code: input.code.toUpperCase(),
        name: input.name,
        kind: input.kind,
      },
    });

    revalidatePath(PAGE_PATH);
    return ok(undefined);
  } catch (err) {
    return toActionResult(err);
  }
}

export async function updateLocationAction(
  _prev: ActionResult | undefined,
  formData: FormData,
): Promise<ActionResult> {
  try {
    const input = parseOrThrow(locationUpdateSchema, formDataToObject(formData));
    const supabase = await getServerSupabase();

    const { data: before } = await supabase
      .from("locations")
      .select("company_id, code, name, kind, city, address")
      .eq("id", input.id)
      .single();
    if (!before) return fail("NOT_FOUND", "Location not found.");

    await requirePermissionInCompany(
      PERMISSIONS.ORGANISATION_MANAGE,
      before.company_id,
    );

    const { error } = await supabase
      .from("locations")
      .update({
        code: input.code.toUpperCase(),
        name: input.name,
        kind: input.kind,
        city: input.city ?? null,
        address: input.address ?? null,
      })
      .eq("id", input.id);

    if (error) {
      if (error.code === "23505") {
        return fail(
          "CONFLICT",
          "A location with that code already exists in this company.",
        );
      }
      return fail("INTERNAL_ERROR", "Could not update the location.");
    }

    await writeAudit({
      action: "location.updated",
      entityType: "locations",
      entityId: input.id,
      companyId: before.company_id,
      previousValues: before,
      newValues: {
        code: input.code.toUpperCase(),
        name: input.name,
        kind: input.kind,
      },
    });

    revalidatePath(PAGE_PATH);
    return ok(undefined);
  } catch (err) {
    return toActionResult(err);
  }
}

export async function archiveLocationAction(
  locationId: string,
  archive: boolean,
): Promise<ActionResult> {
  try {
    const id = parseOrThrow(uuidSchema, locationId);
    const supabase = await getServerSupabase();

    const { data: location } = await supabase
      .from("locations")
      .select("company_id, code, name")
      .eq("id", id)
      .single();
    if (!location) return fail("NOT_FOUND", "Location not found.");

    await requirePermissionInCompany(
      PERMISSIONS.ORGANISATION_MANAGE,
      location.company_id,
    );

    const { error } = await supabase
      .from("locations")
      .update({ is_archived: archive })
      .eq("id", id);
    if (error) return fail("INTERNAL_ERROR", "Could not update the location.");

    await writeAudit({
      action: archive ? "location.archived" : "location.restored",
      entityType: "locations",
      entityId: id,
      companyId: location.company_id,
      newValues: { code: location.code, name: location.name },
    });

    revalidatePath(PAGE_PATH);
    return ok(undefined);
  } catch (err) {
    return toActionResult(err);
  }
}

// Branches ---------------------------------------------------------------

export async function createBranchAction(
  _prev: ActionResult | undefined,
  formData: FormData,
): Promise<ActionResult> {
  try {
    const input = parseOrThrow(branchSchema, formDataToObject(formData));
    await requirePermissionInCompany(
      PERMISSIONS.ORGANISATION_MANAGE,
      input.company_id,
    );
    const supabase = await getServerSupabase();

    if (
      input.location_id &&
      !(await locationBelongsToCompany(
        supabase,
        input.location_id,
        input.company_id,
      ))
    ) {
      return fail("VALIDATION_ERROR", "Please correct the highlighted fields.", {
        location_id: ["Choose a location in the active company"],
      });
    }

    const { data, error } = await supabase
      .from("branches")
      .insert({
        company_id: input.company_id,
        code: input.code.toUpperCase(),
        name: input.name,
        location_id: input.location_id,
        phone: input.phone ?? null,
        email: input.email ?? null,
      })
      .select("id")
      .single();

    if (error || !data) {
      if (error?.code === "23505") {
        return fail(
          "CONFLICT",
          "A branch with that code already exists in this company.",
        );
      }
      return fail("INTERNAL_ERROR", "Could not create the branch.");
    }

    await writeAudit({
      action: "branch.created",
      entityType: "branches",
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

export async function updateBranchAction(
  _prev: ActionResult | undefined,
  formData: FormData,
): Promise<ActionResult> {
  try {
    const input = parseOrThrow(branchUpdateSchema, formDataToObject(formData));
    const supabase = await getServerSupabase();

    const { data: before } = await supabase
      .from("branches")
      .select("company_id, code, name, location_id, phone, email")
      .eq("id", input.id)
      .single();
    if (!before) return fail("NOT_FOUND", "Branch not found.");

    await requirePermissionInCompany(
      PERMISSIONS.ORGANISATION_MANAGE,
      before.company_id,
    );

    if (
      input.location_id &&
      !(await locationBelongsToCompany(
        supabase,
        input.location_id,
        before.company_id,
      ))
    ) {
      return fail("VALIDATION_ERROR", "Please correct the highlighted fields.", {
        location_id: ["Choose a location in the active company"],
      });
    }

    const { error } = await supabase
      .from("branches")
      .update({
        code: input.code.toUpperCase(),
        name: input.name,
        location_id: input.location_id,
        phone: input.phone ?? null,
        email: input.email ?? null,
      })
      .eq("id", input.id);

    if (error) {
      if (error.code === "23505") {
        return fail(
          "CONFLICT",
          "A branch with that code already exists in this company.",
        );
      }
      return fail("INTERNAL_ERROR", "Could not update the branch.");
    }

    await writeAudit({
      action: "branch.updated",
      entityType: "branches",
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

export async function archiveBranchAction(
  branchId: string,
  archive: boolean,
): Promise<ActionResult> {
  try {
    const id = parseOrThrow(uuidSchema, branchId);
    const supabase = await getServerSupabase();

    const { data: branch } = await supabase
      .from("branches")
      .select("company_id, code, name")
      .eq("id", id)
      .single();
    if (!branch) return fail("NOT_FOUND", "Branch not found.");

    await requirePermissionInCompany(
      PERMISSIONS.ORGANISATION_MANAGE,
      branch.company_id,
    );

    const { error } = await supabase
      .from("branches")
      .update({ is_archived: archive })
      .eq("id", id);
    if (error) return fail("INTERNAL_ERROR", "Could not update the branch.");

    await writeAudit({
      action: archive ? "branch.archived" : "branch.restored",
      entityType: "branches",
      entityId: id,
      companyId: branch.company_id,
      newValues: { code: branch.code, name: branch.name },
    });

    revalidatePath(PAGE_PATH);
    return ok(undefined);
  } catch (err) {
    return toActionResult(err);
  }
}
