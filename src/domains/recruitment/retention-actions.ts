"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";

import { getServerSupabase } from "@/lib/database/server";
import { getActiveCompany } from "@/lib/company-context";
import { getAccessContext } from "@/lib/permissions";
import { AppError, ok, toActionResult, type ActionResult } from "@/lib/errors";
import { parseOrThrow } from "@/lib/validation";

/**
 * Candidate retention.
 *
 * Nothing here deletes anything. Requesting builds a list; approving marks it
 * reviewed; the job carries it out. Splitting those three across two people and
 * a scheduler is the point — a single "delete expired candidates" button is one
 * misclick away from destroying records nobody meant to touch.
 */

const companySchema = z.object({ asOf: z.string().optional() });

export async function requestRetentionRunAction(
  input: unknown,
): Promise<ActionResult<{ runId: string }>> {
  try {
    const { asOf } = parseOrThrow(companySchema, input ?? {});
    const company = await getActiveCompany(await getAccessContext());
    if (!company?.id) {
      throw new AppError("VALIDATION_ERROR", "Choose a company first.");
    }

    const supabase = await getServerSupabase();
    const { data, error } = await supabase.rpc("request_retention_run", {
      p_company: company.id,
      ...(asOf ? { p_as_of: asOf } : {}),
    });
    if (error) throw new AppError("FORBIDDEN", error.message);

    revalidatePath("/recruitment/retention");
    return ok({ runId: data as string });
  } catch (error) {
    return toActionResult(error);
  }
}

const approveSchema = z.object({
  runId: z.guid(),
  note: z.string().max(500).optional(),
});

export async function approveRetentionRunAction(
  input: unknown,
): Promise<ActionResult<{ approved: true }>> {
  try {
    const { runId, note } = parseOrThrow(approveSchema, input);
    const supabase = await getServerSupabase();
    const { error } = await supabase.rpc("approve_retention_run", {
      p_run: runId,
      p_note: note,
    });
    if (error) {
      // The database refuses when the approver is the requester. That message
      // is the useful one, so it is passed through rather than replaced.
      throw new AppError("FORBIDDEN", error.message);
    }

    revalidatePath("/recruitment/retention");
    return ok({ approved: true as const });
  } catch (error) {
    return toActionResult(error);
  }
}

const holdSchema = z.object({
  candidateId: z.guid(),
  holdType: z.enum(["legal", "dispute", "investigation", "regulatory", "other"]),
  reason: z.string().min(10).max(500),
  expiresOn: z.string().optional(),
});

export async function placeRetentionHoldAction(
  input: unknown,
): Promise<ActionResult<{ holdId: string }>> {
  try {
    const parsed = parseOrThrow(holdSchema, input);
    const supabase = await getServerSupabase();
    const { data, error } = await supabase.rpc("place_retention_hold", {
      p_candidate: parsed.candidateId,
      p_type: parsed.holdType,
      p_reason: parsed.reason,
      p_expires: parsed.expiresOn,
    });
    if (error) throw new AppError("FORBIDDEN", error.message);

    revalidatePath("/recruitment/retention");
    return ok({ holdId: data as string });
  } catch (error) {
    return toActionResult(error);
  }
}
