"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";

import { getServerSupabase } from "@/lib/database/server";
import {
  requirePermission,
  requirePermissionInCompany,
} from "@/lib/permissions";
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

const organisationSchema = z.object({
  name: nameSchema,
  legal_name: optionalTrimmed,
  registration_number: optionalTrimmed,
  tax_number: optionalTrimmed,
});

const companySchema = z.object({
  organisation_id: uuidSchema,
  code: codeSchema,
  name: nameSchema,
  legal_name: optionalTrimmed,
  registration_number: optionalTrimmed,
  tax_number: optionalTrimmed,
  nssa_number: optionalTrimmed,
  default_currency_code: z
    .string()
    .trim()
    .length(3, "Use a 3-letter currency code")
    .toUpperCase(),
  timezone: z.string().trim().min(1, "Timezone is required").max(64),
  address: optionalTrimmed,
  phone: optionalTrimmed,
  email: emailSchema.nullable().or(z.literal("").transform(() => null)).optional(),
});

const companyUpdateSchema = companySchema
  .omit({ organisation_id: true })
  .extend({ id: uuidSchema });

/** Create the group/holding organisation (first-run bootstrap). */
export async function createOrganisationAction(
  _prev: ActionResult | undefined,
  formData: FormData,
): Promise<ActionResult> {
  try {
    await requirePermission(PERMISSIONS.ORGANISATION_MANAGE);
    const input = parseOrThrow(organisationSchema, formDataToObject(formData));
    const supabase = await getServerSupabase();

    const { data, error } = await supabase
      .from("organisations")
      .insert({
        name: input.name,
        legal_name: input.legal_name ?? null,
        registration_number: input.registration_number ?? null,
        tax_number: input.tax_number ?? null,
      })
      .select("id")
      .single();

    if (error || !data) {
      return fail("INTERNAL_ERROR", "Could not create the organisation.");
    }

    await writeAudit({
      action: "organisation.created",
      entityType: "organisations",
      entityId: data.id,
      newValues: { name: input.name },
    });

    revalidatePath("/organisation/companies");
    return ok(undefined);
  } catch (err) {
    return toActionResult(err);
  }
}

export async function createCompanyAction(
  _prev: ActionResult | undefined,
  formData: FormData,
): Promise<ActionResult> {
  try {
    const ctx = await requirePermission(PERMISSIONS.ORGANISATION_MANAGE);
    const input = parseOrThrow(companySchema, formDataToObject(formData));
    const supabase = await getServerSupabase();

    const { data, error } = await supabase
      .from("companies")
      .insert({
        organisation_id: input.organisation_id,
        code: input.code.toUpperCase(),
        name: input.name,
        legal_name: input.legal_name ?? null,
        registration_number: input.registration_number ?? null,
        tax_number: input.tax_number ?? null,
        nssa_number: input.nssa_number ?? null,
        default_currency_code: input.default_currency_code,
        timezone: input.timezone,
        address: input.address ?? null,
        phone: input.phone ?? null,
        email: input.email ?? null,
      })
      .select("id")
      .single();

    if (error) {
      if (error.code === "23505") {
        return fail("CONFLICT", "A company with that code already exists.");
      }
      return fail("INTERNAL_ERROR", "Could not create the company.");
    }

    // Give the creator visibility of the new company so it does not vanish
    // from their own scope (harmless if they already hold group access).
    await supabase.from("user_company_scopes").insert({
      user_id: ctx.userId,
      company_id: data.id,
      granted_by: ctx.userId,
    });

    await writeAudit({
      action: "company.created",
      entityType: "companies",
      entityId: data.id,
      companyId: data.id,
      newValues: { code: input.code.toUpperCase(), name: input.name },
    });

    revalidatePath("/organisation/companies");
    revalidatePath("/", "layout");
    return ok(undefined);
  } catch (err) {
    return toActionResult(err);
  }
}

export async function updateCompanyAction(
  _prev: ActionResult | undefined,
  formData: FormData,
): Promise<ActionResult> {
  try {
    const input = parseOrThrow(companyUpdateSchema, formDataToObject(formData));
    await requirePermissionInCompany(PERMISSIONS.ORGANISATION_MANAGE, input.id);
    const supabase = await getServerSupabase();

    const { data: before } = await supabase
      .from("companies")
      .select("code, name, legal_name, default_currency_code, timezone, email, phone")
      .eq("id", input.id)
      .single();
    if (!before) return fail("NOT_FOUND", "Company not found.");

    const { error } = await supabase
      .from("companies")
      .update({
        code: input.code.toUpperCase(),
        name: input.name,
        legal_name: input.legal_name ?? null,
        registration_number: input.registration_number ?? null,
        tax_number: input.tax_number ?? null,
        nssa_number: input.nssa_number ?? null,
        default_currency_code: input.default_currency_code,
        timezone: input.timezone,
        address: input.address ?? null,
        phone: input.phone ?? null,
        email: input.email ?? null,
      })
      .eq("id", input.id);

    if (error) {
      if (error.code === "23505") {
        return fail("CONFLICT", "A company with that code already exists.");
      }
      return fail("INTERNAL_ERROR", "Could not update the company.");
    }

    await writeAudit({
      action: "company.updated",
      entityType: "companies",
      entityId: input.id,
      companyId: input.id,
      previousValues: before,
      newValues: { code: input.code.toUpperCase(), name: input.name },
    });

    revalidatePath("/organisation/companies");
    revalidatePath("/", "layout");
    return ok(undefined);
  } catch (err) {
    return toActionResult(err);
  }
}

export async function archiveCompanyAction(
  companyId: string,
  archive: boolean,
): Promise<ActionResult> {
  try {
    const id = parseOrThrow(uuidSchema, companyId);
    await requirePermissionInCompany(PERMISSIONS.ORGANISATION_MANAGE, id);
    const supabase = await getServerSupabase();

    const { error } = await supabase
      .from("companies")
      .update({ is_archived: archive })
      .eq("id", id);
    if (error) return fail("INTERNAL_ERROR", "Could not update the company.");

    await writeAudit({
      action: archive ? "company.archived" : "company.restored",
      entityType: "companies",
      entityId: id,
      companyId: id,
    });

    revalidatePath("/organisation/companies");
    revalidatePath("/", "layout");
    return ok(undefined);
  } catch (err) {
    return toActionResult(err);
  }
}
