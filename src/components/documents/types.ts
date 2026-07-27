/**
 * Client-safe view models for the documents module. These shapes cross the
 * server/client boundary, so they must never carry storage paths or any
 * other server-only detail. Signed URLs are fetched on click and never
 * stored in these models.
 */

export const MAX_UPLOAD_BYTES = 10 * 1024 * 1024;
export const UPLOAD_ACCEPT = ".pdf,.jpg,.jpeg,.png,.webp,.doc,.docx,.xls,.xlsx";

export interface DocumentVersionView {
  id: string;
  versionNo: number;
  fileName: string;
  sizeBytes: number;
  note: string | null;
  uploadedBy: string;
  uploadedAt: string;
}

export type ExpiryStatus = "expired" | "expiring" | null;

export interface DocumentView {
  id: string;
  title: string;
  status: "active" | "archived";
  categoryId: string;
  categoryName: string;
  currentVersion: number;
  /** Latest version id, used for one-click view/download. */
  currentVersionId: string | null;
  expiryLabel: string | null;
  expiryStatus: ExpiryStatus;
  uploadedAt: string;
  canAddVersion: boolean;
  versions: DocumentVersionView[];
}

export interface CategoryGroup {
  categoryId: string;
  categoryName: string;
  documents: DocumentView[];
}

export type ChecklistStatus = "provided" | "missing" | "expiring" | "expired";

export interface ChecklistItem {
  categoryId: string;
  categoryName: string;
  isMandatory: boolean;
  status: ChecklistStatus;
}

export interface UploadCategory {
  id: string;
  name: string;
  requiresExpiry: boolean;
}

export interface AccessLogView {
  id: string;
  action: string;
  documentTitle: string;
  userName: string;
  occurredAt: string;
}
