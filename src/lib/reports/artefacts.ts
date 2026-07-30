import "server-only";

import { getAdminSupabase } from "@/lib/database/admin";
import { AppError } from "@/lib/errors";
import { log } from "@/lib/logging";

import type { ExportFormat } from "./types";

/**
 * Storage for rendered exports.
 *
 * The bucket is private and carries no client policies at all, so `anon` and
 * `authenticated` cannot list, read or write it. Every byte moves through the
 * service role, and only after the caller's ownership of the job has been
 * checked against the database.
 *
 * Two decisions worth stating, because both look like paranoia until the day
 * they are not.
 *
 * **The path is random and carries no meaning.** It would be convenient to
 * write `acacia/payroll_summary/2026-07.xlsx`. That turns the object key into a
 * guessable name and, worse, makes the path itself disclosive — a bucket
 * listing leaked in a backup would tell you which companies run which reports.
 * The path is a UUID pair and tells a reader nothing.
 *
 * **The signed URL is minted per download and lives for one minute.** Storing a
 * long-lived URL would mean the link, not the permission, becomes the access
 * control — and links get forwarded, pasted into tickets and archived in inboxes
 * long after the person's access is revoked.
 */

export const EXPORTS_BUCKET = "report-exports";

/**
 * How long a download link stays valid. Deliberately short: it exists to carry
 * the browser from the click to the file, not to be saved.
 */
export const SIGNED_URL_TTL_SECONDS = 60;

/**
 * How long the artefact itself is kept before the sweeper deletes it.
 *
 * A day, because an export is a snapshot of what somebody could read at the
 * moment they asked. Kept longer it quietly becomes a copy of last quarter's
 * salaries that outlives the access rights of the person who made it — and
 * nobody remembers it is there to review it.
 */
export const ARTEFACT_TTL_SECONDS = 24 * 60 * 60;

const CONTENT_TYPE: Record<ExportFormat, string> = {
  csv: "text/csv",
  xlsx: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  pdf: "application/pdf",
};

/** Opaque by construction: nothing about the report or the company is in it. */
export function artefactPath(jobId: string, format: ExportFormat): string {
  return `${jobId}/${crypto.randomUUID()}.${format}`;
}

export async function putArtefact(
  path: string,
  body: Buffer,
  format: ExportFormat,
): Promise<void> {
  const admin = getAdminSupabase();
  const { error } = await admin.storage
    .from(EXPORTS_BUCKET)
    .upload(path, body, {
      contentType: CONTENT_TYPE[format],
      upsert: false,
      // The sweeper is the only thing that should remove these, and it records
      // the removal. An overwrite would lose that.
      cacheControl: "no-store",
    });
  if (error) {
    throw new AppError(
      "INTERNAL_ERROR",
      `The export could not be stored: ${error.message}`,
    );
  }
}

/**
 * A short-lived URL for a file the caller has already been shown to own.
 * This function does NOT check ownership — its callers do, against the
 * database, before they get here. Keeping the check out of the storage layer
 * means it cannot be satisfied by knowing a path.
 */
export async function signArtefact(
  path: string,
  downloadAs: string,
): Promise<string> {
  const admin = getAdminSupabase();
  const { data, error } = await admin.storage
    .from(EXPORTS_BUCKET)
    .createSignedUrl(path, SIGNED_URL_TTL_SECONDS, { download: downloadAs });
  if (error || !data?.signedUrl) {
    throw new AppError(
      "NOT_FOUND",
      "That export is no longer available. Exports are deleted after a day; please run it again.",
    );
  }
  return data.signedUrl;
}

/** Best-effort removal. Reports failures rather than throwing: the sweeper
 *  has already marked the row expired, and an orphaned object is a smaller
 *  problem than a sweep that halts on the first missing file. */
export async function deleteArtefacts(paths: string[]): Promise<number> {
  if (paths.length === 0) return 0;
  const admin = getAdminSupabase();
  const { data, error } = await admin.storage
    .from(EXPORTS_BUCKET)
    .remove(paths);
  if (error) {
    log.error("export.sweep_failed", { count: paths.length, error: error.message });
    return 0;
  }
  return data?.length ?? 0;
}
