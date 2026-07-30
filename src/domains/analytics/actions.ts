"use server";

import { z } from "zod";

import { getServerSupabase } from "@/lib/database/server";
import { getActiveCompany } from "@/lib/company-context";
import { getAccessContext } from "@/lib/permissions";
import { AppError, ok, toActionResult, type ActionResult } from "@/lib/errors";
import { parseOrThrow } from "@/lib/validation";
import { sanitiseParameters } from "./queries";

/**
 * Exports moved to `./export-actions` when they grew past CSV.
 *
 * The version that lived here re-ran the report and returned the bytes to the
 * browser, which was fine for a screenful and wrong in two ways for anything
 * larger: it capped the file at 500 rows while recording the full count in the
 * audit log, and it had nowhere to put a file too big to build in a request.
 */

const saveViewSchema = z.object({
  reportId: z.guid(),
  name: z.string().min(1).max(120),
  parameters: z.record(z.string(), z.string().max(64)).default({}),
  isShared: z.boolean().default(false),
});

export async function saveReportViewAction(
  input: unknown,
): Promise<ActionResult<{ id: string }>> {
  try {
    const parsed = parseOrThrow(saveViewSchema, input);
    const supabase = await getServerSupabase();
    const {
      data: { user },
    } = await supabase.auth.getUser();
    if (!user) throw new AppError("UNAUTHENTICATED", "Not signed in.");

    const company = await getActiveCompany(await getAccessContext());
    const { data, error } = await supabase
      .from("saved_report_views")
      .insert({
        report_id: parsed.reportId,
        owner_user_id: user.id,
        company_id: company?.id ?? null,
        name: parsed.name,
        parameters: sanitiseParameters(parsed.parameters) as never,
        is_shared: parsed.isShared,
      })
      .select("id")
      .single();
    if (error) throw new AppError("INTERNAL_ERROR", error.message);
    return ok({ id: data.id });
  } catch (error) {
    return toActionResult(error);
  }
}
