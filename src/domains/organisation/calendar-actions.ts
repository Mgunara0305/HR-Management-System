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

const CALENDARS_PATH = "/organisation/calendars";

/** HTML checkboxes submit "on" when ticked and are absent otherwise. */
const checkboxSchema = z.preprocess((v) => v === "on", z.boolean());

const dateSchema = z
  .string()
  .trim()
  .regex(/^\d{4}-\d{2}-\d{2}$/, "Enter a valid date");

const weekdayFields = {
  working_0: checkboxSchema,
  working_1: checkboxSchema,
  working_2: checkboxSchema,
  working_3: checkboxSchema,
  working_4: checkboxSchema,
  working_5: checkboxSchema,
  working_6: checkboxSchema,
} as const;

const calendarCreateSchema = z.object({
  company_id: uuidSchema,
  code: codeSchema,
  name: nameSchema,
  is_default: checkboxSchema,
  ...weekdayFields,
});

const calendarUpdateSchema = z.object({
  id: uuidSchema,
  name: nameSchema,
  is_default: checkboxSchema,
  ...weekdayFields,
});

const holidaySchema = z.object({
  company_id: uuidSchema,
  holiday_date: dateSchema,
  name: nameSchema,
  is_paid: checkboxSchema,
  is_recurring_annual: checkboxSchema,
});

type WeekdayFlags = { [K in keyof typeof weekdayFields]: boolean };

function weekdayRows(calendarId: string, flags: WeekdayFlags) {
  const perDay = [
    flags.working_0,
    flags.working_1,
    flags.working_2,
    flags.working_3,
    flags.working_4,
    flags.working_5,
    flags.working_6,
  ];
  return perDay.map((isWorking, weekday) => ({
    calendar_id: calendarId,
    weekday,
    is_working: isWorking,
    day_fraction: 1.0,
  }));
}

// Working calendars -----------------------------------------------------------

export async function createWorkingCalendarAction(
  _prev: ActionResult | undefined,
  formData: FormData,
): Promise<ActionResult> {
  try {
    const input = parseOrThrow(calendarCreateSchema, formDataToObject(formData));
    await requirePermissionInCompany(
      PERMISSIONS.ORGANISATION_MANAGE,
      input.company_id,
    );
    const supabase = await getServerSupabase();

    const { data, error } = await supabase
      .from("working_calendars")
      .insert({
        company_id: input.company_id,
        code: input.code.toUpperCase(),
        name: input.name,
        is_default: input.is_default,
      })
      .select("id")
      .single();

    if (error || !data) {
      if (error?.code === "23505") {
        return fail("CONFLICT", "A calendar with that code already exists.");
      }
      return fail("INTERNAL_ERROR", "Could not create the calendar.");
    }

    // Keep a single default per company.
    if (input.is_default) {
      await supabase
        .from("working_calendars")
        .update({ is_default: false })
        .eq("company_id", input.company_id)
        .neq("id", data.id);
    }

    const { error: daysError } = await supabase
      .from("calendar_working_days")
      .insert(weekdayRows(data.id, input));

    await writeAudit({
      action: "working_calendar.created",
      entityType: "working_calendars",
      entityId: data.id,
      companyId: input.company_id,
      newValues: {
        code: input.code.toUpperCase(),
        name: input.name,
        is_default: input.is_default,
      },
    });

    if (daysError) {
      return fail(
        "INTERNAL_ERROR",
        "The calendar was created but its working days could not be saved. Edit the calendar to set them.",
      );
    }

    revalidatePath(CALENDARS_PATH);
    return ok(undefined);
  } catch (err) {
    return toActionResult(err);
  }
}

export async function updateWorkingCalendarAction(
  _prev: ActionResult | undefined,
  formData: FormData,
): Promise<ActionResult> {
  try {
    const input = parseOrThrow(calendarUpdateSchema, formDataToObject(formData));
    const supabase = await getServerSupabase();

    const { data: before } = await supabase
      .from("working_calendars")
      .select("company_id, code, name, is_default")
      .eq("id", input.id)
      .single();
    if (!before) return fail("NOT_FOUND", "Calendar not found.");

    await requirePermissionInCompany(
      PERMISSIONS.ORGANISATION_MANAGE,
      before.company_id,
    );

    const { error } = await supabase
      .from("working_calendars")
      .update({ name: input.name, is_default: input.is_default })
      .eq("id", input.id);
    if (error) return fail("INTERNAL_ERROR", "Could not update the calendar.");

    // Keep a single default per company.
    if (input.is_default) {
      await supabase
        .from("working_calendars")
        .update({ is_default: false })
        .eq("company_id", before.company_id)
        .neq("id", input.id);
    }

    // Replace the seven weekday rows atomically enough for configuration data:
    // delete then re-insert against the (calendar_id, weekday) unique key.
    const { error: deleteError } = await supabase
      .from("calendar_working_days")
      .delete()
      .eq("calendar_id", input.id);
    if (deleteError) {
      return fail("INTERNAL_ERROR", "Could not update the working days.");
    }

    const { error: daysError } = await supabase
      .from("calendar_working_days")
      .insert(weekdayRows(input.id, input));
    if (daysError) {
      return fail("INTERNAL_ERROR", "Could not update the working days.");
    }

    await writeAudit({
      action: "working_calendar.updated",
      entityType: "working_calendars",
      entityId: input.id,
      companyId: before.company_id,
      previousValues: { name: before.name, is_default: before.is_default },
      newValues: { name: input.name, is_default: input.is_default },
    });

    revalidatePath(CALENDARS_PATH);
    return ok(undefined);
  } catch (err) {
    return toActionResult(err);
  }
}

export async function archiveWorkingCalendarAction(
  calendarId: string,
  archive: boolean,
): Promise<ActionResult> {
  try {
    const id = parseOrThrow(uuidSchema, calendarId);
    const supabase = await getServerSupabase();

    const { data: calendar } = await supabase
      .from("working_calendars")
      .select("company_id, code, name")
      .eq("id", id)
      .single();
    if (!calendar) return fail("NOT_FOUND", "Calendar not found.");

    await requirePermissionInCompany(
      PERMISSIONS.ORGANISATION_MANAGE,
      calendar.company_id,
    );

    const { error } = await supabase
      .from("working_calendars")
      .update({ is_archived: archive })
      .eq("id", id);
    if (error) return fail("INTERNAL_ERROR", "Could not update the calendar.");

    await writeAudit({
      action: archive ? "working_calendar.archived" : "working_calendar.restored",
      entityType: "working_calendars",
      entityId: id,
      companyId: calendar.company_id,
    });

    revalidatePath(CALENDARS_PATH);
    return ok(undefined);
  } catch (err) {
    return toActionResult(err);
  }
}

// Public holidays ---------------------------------------------------------------

export async function addPublicHolidayAction(
  _prev: ActionResult | undefined,
  formData: FormData,
): Promise<ActionResult> {
  try {
    const input = parseOrThrow(holidaySchema, formDataToObject(formData));
    await requirePermissionInCompany(
      PERMISSIONS.ORGANISATION_MANAGE,
      input.company_id,
    );
    const supabase = await getServerSupabase();

    const { data, error } = await supabase
      .from("public_holidays")
      .insert({
        company_id: input.company_id,
        organisation_id: null,
        branch_id: null,
        holiday_date: input.holiday_date,
        name: input.name,
        is_paid: input.is_paid,
        is_recurring_annual: input.is_recurring_annual,
        source: "manual",
      })
      .select("id")
      .single();

    if (error || !data) {
      if (error?.code === "23505") {
        return fail(
          "CONFLICT",
          "A holiday with that name already exists on that date.",
        );
      }
      return fail("INTERNAL_ERROR", "Could not add the holiday.");
    }

    await writeAudit({
      action: "public_holiday.added",
      entityType: "public_holidays",
      entityId: data.id,
      companyId: input.company_id,
      newValues: {
        holiday_date: input.holiday_date,
        name: input.name,
        is_paid: input.is_paid,
        is_recurring_annual: input.is_recurring_annual,
      },
    });

    revalidatePath(CALENDARS_PATH);
    return ok(undefined);
  } catch (err) {
    return toActionResult(err);
  }
}

export async function deletePublicHolidayAction(
  holidayId: string,
): Promise<ActionResult> {
  try {
    const id = parseOrThrow(uuidSchema, holidayId);
    const supabase = await getServerSupabase();

    const { data: holiday } = await supabase
      .from("public_holidays")
      .select("company_id, holiday_date, name")
      .eq("id", id)
      .single();
    if (!holiday) return fail("NOT_FOUND", "Holiday not found.");
    if (!holiday.company_id) {
      return fail(
        "FORBIDDEN",
        "Organisation-wide holidays cannot be removed from this page.",
      );
    }

    await requirePermissionInCompany(
      PERMISSIONS.ORGANISATION_MANAGE,
      holiday.company_id,
    );

    const { error } = await supabase
      .from("public_holidays")
      .delete()
      .eq("id", id);
    if (error) return fail("INTERNAL_ERROR", "Could not remove the holiday.");

    await writeAudit({
      action: "public_holiday.removed",
      entityType: "public_holidays",
      entityId: id,
      companyId: holiday.company_id,
      previousValues: {
        holiday_date: holiday.holiday_date,
        name: holiday.name,
      },
    });

    revalidatePath(CALENDARS_PATH);
    return ok(undefined);
  } catch (err) {
    return toActionResult(err);
  }
}
