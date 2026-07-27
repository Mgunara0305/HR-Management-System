import "server-only";

import { headers } from "next/headers";

import { getServerSupabase } from "@/lib/database/server";
import { getAdminSupabase } from "@/lib/database/admin";
import { AppError } from "@/lib/errors";
import { log } from "@/lib/logging";

/**
 * Employee document storage service.
 *
 * The bucket is private with NO client policies: every byte moves through
 * these functions. Authorisation happens in the database first (RLS on
 * documents/document_versions via the caller's client); only then does the
 * service role touch storage. Paths are never authorisation.
 */

export const DOCUMENTS_BUCKET = "employee-documents";
export const SIGNED_URL_TTL_SECONDS = 60;
export const MAX_UPLOAD_BYTES = 10 * 1024 * 1024;

export const ALLOWED_MIME_TYPES = new Set([
  "application/pdf",
  "image/jpeg",
  "image/png",
  "image/webp",
  "application/msword",
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  "application/vnd.ms-excel",
  "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
]);

function sanitizeFileName(name: string): string {
  return name.replace(/[^A-Za-z0-9._-]/g, "_").slice(0, 120) || "file";
}

async function requestIp(): Promise<string | undefined> {
  const h = await headers();
  return h.get("x-forwarded-for")?.split(",")[0]?.trim() ?? undefined;
}

/**
 * Store a new version for a document the caller may write to.
 * The version row is inserted with the CALLER's client so RLS decides;
 * only after that does the service role write the file.
 */
export async function storeDocumentVersion(input: {
  documentId: string;
  file: File;
  note?: string | null;
}): Promise<{ versionId: string; versionNo: number }> {
  const { documentId, file } = input;

  if (file.size <= 0 || file.size > MAX_UPLOAD_BYTES) {
    throw new AppError(
      "VALIDATION_ERROR",
      "Files must be between 1 byte and 10 MB.",
      { file: ["Files must be between 1 byte and 10 MB."] },
    );
  }
  if (!ALLOWED_MIME_TYPES.has(file.type)) {
    throw new AppError(
      "VALIDATION_ERROR",
      "Unsupported file type. Allowed: PDF, JPEG, PNG, WebP, Word, Excel.",
      { file: ["Unsupported file type."] },
    );
  }

  const supabase = await getServerSupabase();

  // RLS-checked read; also gives us the pieces of the storage path.
  const { data: doc } = await supabase
    .from("documents")
    .select("id, company_id, employee_id, current_version, status")
    .eq("id", documentId)
    .single();
  if (!doc) throw new AppError("NOT_FOUND", "Document not found.");
  if (doc.status !== "active") {
    throw new AppError("CONFLICT", "Archived documents cannot receive new versions.");
  }

  const versionNo = doc.current_version + 1;
  const storagePath = `${doc.company_id}/${doc.employee_id}/${doc.id}/v${versionNo}-${sanitizeFileName(file.name)}`;

  // 1) Version row via the caller (RLS enforces write rights).
  const { data: version, error: insertError } = await supabase
    .from("document_versions")
    .insert({
      document_id: documentId,
      version_no: versionNo,
      storage_path: storagePath,
      file_name: file.name.slice(0, 200),
      mime_type: file.type,
      size_bytes: file.size,
      note: input.note ?? null,
    })
    .select("id")
    .single();
  if (insertError || !version) {
    if (insertError?.code === "42501") {
      throw new AppError("DOCUMENT_ACCESS_DENIED", "You may not upload to this document.");
    }
    throw new AppError("INTERNAL_ERROR", "Could not record the document version.");
  }

  // 2) Bytes via the service role (bucket has no client access).
  const admin = getAdminSupabase();
  const { error: uploadError } = await admin.storage
    .from(DOCUMENTS_BUCKET)
    .upload(storagePath, file, { contentType: file.type, upsert: false });
  if (uploadError) {
    log.error("documents.upload_failed", { documentId, error: uploadError.message });
    throw new AppError("INTERNAL_ERROR", "The file could not be stored. Try again.");
  }

  await supabase
    .from("documents")
    .update({ current_version: versionNo })
    .eq("id", documentId);

  await supabase.from("document_access_logs").insert({
    document_id: documentId,
    version_id: version.id,
    user_id: (await supabase.auth.getUser()).data.user?.id ?? null,
    action: "upload",
    ip_address: (await requestIp()) ?? null,
  });

  return { versionId: version.id, versionNo };
}

/**
 * Issue a short-lived signed URL for a version the caller may see.
 * Visibility is proven by an RLS-checked select; access is logged.
 */
export async function getSignedDocumentUrl(input: {
  versionId: string;
  action: "view" | "download";
}): Promise<{ url: string; fileName: string; mimeType: string }> {
  const supabase = await getServerSupabase();

  const { data: version } = await supabase
    .from("document_versions")
    .select("id, document_id, storage_path, file_name, mime_type")
    .eq("id", input.versionId)
    .single();
  if (!version) {
    // Either it does not exist or RLS filtered it: identical answer.
    throw new AppError("DOCUMENT_ACCESS_DENIED", "You may not access this document.");
  }

  const admin = getAdminSupabase();
  const { data: signed, error } = await admin.storage
    .from(DOCUMENTS_BUCKET)
    .createSignedUrl(version.storage_path, SIGNED_URL_TTL_SECONDS, {
      download: input.action === "download" ? version.file_name : undefined,
    });
  if (error || !signed) {
    log.error("documents.sign_failed", { versionId: input.versionId, error: error?.message });
    throw new AppError("INTERNAL_ERROR", "Could not generate a document link.");
  }

  await supabase.from("document_access_logs").insert({
    document_id: version.document_id,
    version_id: version.id,
    user_id: (await supabase.auth.getUser()).data.user?.id ?? null,
    action: input.action,
    ip_address: (await requestIp()) ?? null,
  });

  return {
    url: signed.signedUrl,
    fileName: version.file_name,
    mimeType: version.mime_type,
  };
}
