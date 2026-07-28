"use server";

import { revalidatePath } from "next/cache";
import Papa from "papaparse";
import { z } from "zod";

import { getServerSupabase } from "@/lib/database/server";
import { getAccessContext, requirePermissionInCompany } from "@/lib/permissions";
import { PERMISSIONS } from "@/lib/permissions/keys";
import { writeAudit } from "@/lib/audit";
import { fail, ok, toActionResult, type ActionResult } from "@/lib/errors";
import { parseOrThrow, uuidSchema } from "@/lib/validation";
import type { Json } from "@/lib/database/types";

/**
 * Attendance CSV import (single-step): parse server-side, validate every
 * row, refuse the whole file when any row is invalid (no silent bad data),
 * then insert raw clock events (source 'import') and re-derive each
 * employee-day. The job + rows tables record the full outcome.
 *
 * Template columns: employee_number,date,clock_in,clock_out
 * (date YYYY-MM-DD or DD/MM/YYYY; times HH:MM in the company's local time)
 */

const rowSchema = z.object({
  employee_number: z.string().trim().min(1),
  date: z.string().trim().min(8),
  clock_in: z.string().trim().regex(/^\d{1,2}:\d{2}$/, "HH:MM"),
  clock_out: z
    .string()
    .trim()
    .regex(/^\d{1,2}:\d{2}$/, "HH:MM")
    .or(z.literal(""))
    .optional(),
});

function normaliseDate(raw: string): string | null {
  const iso = /^(\d{4})-(\d{2})-(\d{2})$/.exec(raw);
  if (iso) return raw;
  const dmy = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(raw);
  if (dmy) {
    const [, d, m, y] = dmy;
    const date = new Date(Date.UTC(Number(y), Number(m) - 1, Number(d)));
    if (
      date.getUTCFullYear() !== Number(y) ||
      date.getUTCMonth() !== Number(m) - 1 ||
      date.getUTCDate() !== Number(d)
    ) {
      return null;
    }
    return `${y}-${m.padStart(2, "0")}-${d.padStart(2, "0")}`;
  }
  return null;
}

export async function importAttendanceCsvAction(
  _prev: ActionResult<{ imported: number }> | undefined,
  formData: FormData,
): Promise<ActionResult<{ imported: number }>> {
  try {
    const ctx = await getAccessContext();
    const companyId = parseOrThrow(uuidSchema, String(formData.get("company_id") ?? ""));
    await requirePermissionInCompany(PERMISSIONS.ATTENDANCE_IMPORT, companyId);

    const file = formData.get("file");
    if (!(file instanceof File) || file.size === 0) {
      return fail("VALIDATION_ERROR", "Choose a CSV file to import.", {
        file: ["Choose a CSV file to import."],
      });
    }
    if (file.size > 2 * 1024 * 1024) {
      return fail("VALIDATION_ERROR", "Attendance imports are limited to 2 MB.");
    }

    const text = (await file.text()).replace(/^﻿/, "");
    const parsed = Papa.parse<Record<string, string>>(text, {
      header: true,
      skipEmptyLines: true,
    });
    const rows = parsed.data;
    if (rows.length === 0) return fail("VALIDATION_ERROR", "The file has no data rows.");
    if (rows.length > 1000) {
      return fail("VALIDATION_ERROR", "Attendance imports are limited to 1000 rows.");
    }

    const supabase = await getServerSupabase();

    // Company timezone for local-time interpretation.
    const { data: company } = await supabase
      .from("companies")
      .select("timezone")
      .eq("id", companyId)
      .single();
    const tz = company?.timezone ?? "Africa/Harare";

    // Resolve employee numbers in one read (RLS-scoped).
    const numbers = [...new Set(rows.map((r) => (r.employee_number ?? "").trim()))];
    const { data: employees } = await supabase
      .from("employees")
      .select("id, employee_number")
      .eq("company_id", companyId)
      .in("employee_number", numbers);
    const byNumber = new Map((employees ?? []).map((e) => [e.employee_number, e.id]));

    // Validate everything before importing anything.
    const errors: { row: number; message: string }[] = [];
    const prepared: {
      row: number;
      employeeId: string;
      date: string;
      clockIn: string;
      clockOut: string | null;
      raw: Record<string, string>;
    }[] = [];

    rows.forEach((raw, index) => {
      const rowNo = index + 1;
      const check = rowSchema.safeParse(raw);
      if (!check.success) {
        errors.push({ row: rowNo, message: check.error.issues[0]?.message ?? "Invalid row" });
        return;
      }
      const date = normaliseDate(check.data.date);
      if (!date) {
        errors.push({ row: rowNo, message: "Invalid date (use YYYY-MM-DD or DD/MM/YYYY)" });
        return;
      }
      const employeeId = byNumber.get(check.data.employee_number.trim());
      if (!employeeId) {
        errors.push({
          row: rowNo,
          message: `Unknown employee number ${check.data.employee_number}`,
        });
        return;
      }
      prepared.push({
        row: rowNo,
        employeeId,
        date,
        clockIn: check.data.clock_in,
        clockOut: check.data.clock_out || null,
        raw,
      });
    });

    // Record the job regardless of outcome.
    const jobId = crypto.randomUUID();
    await supabase.from("attendance_import_jobs").insert({
      id: jobId,
      company_id: companyId,
      file_name: file.name.slice(0, 200),
      status: errors.length > 0 ? "failed" : "validated",
      totals: { rows: rows.length, valid: prepared.length, invalid: errors.length },
      created_by: ctx.userId,
    });
    await supabase.from("attendance_import_rows").insert(
      rows.map((raw, index) => {
        const err = errors.find((e) => e.row === index + 1);
        return {
          job_id: jobId,
          row_no: index + 1,
          raw: raw as Json,
          status: err ? ("invalid" as const) : ("valid" as const),
          errors: (err ? [err.message] : []) as Json,
        };
      }),
    );

    if (errors.length > 0) {
      const preview = errors
        .slice(0, 5)
        .map((e) => `row ${e.row}: ${e.message}`)
        .join("; ");
      return fail(
        "VALIDATION_ERROR",
        `${errors.length} invalid row(s) — nothing was imported. ${preview}${errors.length > 5 ? "…" : ""}`,
      );
    }

    // Import: raw events with local→UTC conversion handled by Postgres.
    let imported = 0;
    for (const p of prepared) {
      const events: { time: string; kind: "in" | "out" }[] = [
        { time: p.clockIn, kind: "in" },
      ];
      if (p.clockOut) events.push({ time: p.clockOut, kind: "out" });

      for (const event of events) {
        // Wall-clock time in the company timezone; PostgreSQL parses the
        // zone name in the timestamptz literal (e.g. '… 08:30 Africa/Harare').
        const { error } = await supabase.rpc("record_clock_event", {
          p_employee: p.employeeId,
          p_kind: event.kind,
          p_event_time: `${p.date} ${event.time.padStart(5, "0")} ${tz}`,
          p_source: "import",
        });
        if (error) {
          await supabase
            .from("attendance_import_jobs")
            .update({
              status: "failed",
              totals: { rows: rows.length, imported, failed_at_row: p.row },
              finished_at: new Date().toISOString(),
            })
            .eq("id", jobId);
          return fail(
            "CONFLICT",
            `Import stopped at row ${p.row}: ${error.message}. ${imported} row(s) were imported; fix the file and re-run (duplicates are skipped automatically).`,
          );
        }
      }
      await supabase
        .from("attendance_import_rows")
        .update({ status: "imported" })
        .eq("job_id", jobId)
        .eq("row_no", p.row);
      imported += 1;
    }

    await supabase
      .from("attendance_import_jobs")
      .update({
        status: "imported",
        totals: { rows: rows.length, imported },
        finished_at: new Date().toISOString(),
      })
      .eq("id", jobId);

    await writeAudit({
      action: "attendance.imported",
      entityType: "attendance_import_jobs",
      entityId: jobId,
      companyId,
      newValues: { rows: rows.length, imported },
    });

    revalidatePath("/attendance/admin");
    return ok({ imported });
  } catch (err) {
    return toActionResult(err);
  }
}
