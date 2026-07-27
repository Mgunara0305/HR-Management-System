import "server-only";

import { getServerSupabase } from "@/lib/database/server";
import type {
  DocumentCategoryRow,
  DocumentRow,
  RequiredDocumentRuleRow,
} from "@/lib/database/types";
import type {
  AccessLogView,
  CategoryGroup,
  ChecklistItem,
  ChecklistStatus,
  DocumentVersionView,
  DocumentView,
  ExpiryStatus,
  UploadCategory,
} from "@/components/documents/types";

/** Days before expiry at which a document counts as "expiring". */
const EXPIRY_WARNING_DAYS = 30;

export interface EmployeeDocumentData {
  groups: CategoryGroup[];
  archived: DocumentView[];
  checklist: ChecklistItem[];
  /** Categories the viewer may upload into (empty = no upload button). */
  uploadCategories: UploadCategory[];
}

const dateFormat = new Intl.DateTimeFormat("en-GB", {
  day: "numeric",
  month: "short",
  year: "numeric",
});
const dateTimeFormat = new Intl.DateTimeFormat("en-GB", {
  day: "numeric",
  month: "short",
  year: "numeric",
  hour: "2-digit",
  minute: "2-digit",
});

function formatTimestamp(iso: string): string {
  return dateTimeFormat.format(new Date(iso));
}

/** Format a date-only string without timezone drift. */
function formatDateOnly(dateStr: string): string {
  const [y, m, d] = dateStr.split("-").map(Number);
  if (!y || !m || !d) return dateStr;
  return dateFormat.format(new Date(y, m - 1, d));
}

/** Whole days from today (local) to a date-only string. */
function daysFromToday(dateStr: string): number {
  const [y, m, d] = dateStr.split("-").map(Number);
  if (!y || !m || !d) return 0;
  const now = new Date();
  const today = Date.UTC(now.getFullYear(), now.getMonth(), now.getDate());
  const target = Date.UTC(y, m - 1, d);
  return Math.round((target - today) / 86_400_000);
}

function expiryStatusOf(expiryDate: string | null): ExpiryStatus {
  if (!expiryDate) return null;
  const days = daysFromToday(expiryDate);
  if (days < 0) return "expired";
  if (days <= EXPIRY_WARNING_DAYS) return "expiring";
  return null;
}

/**
 * Resolve which required-document rules apply to one employee.
 * Group rules (company_id null) provide defaults; a company rule for the
 * same category + employment type overrides the group rule. A rule with a
 * null employment type applies to all types; a type-specific rule wins
 * over the wildcard for the same category.
 */
function resolveRequiredRules(
  rules: RequiredDocumentRuleRow[],
  companyId: string,
  employmentType: string,
): RequiredDocumentRuleRow[] {
  const applicable = rules.filter(
    (r) =>
      (r.company_id === null || r.company_id === companyId) &&
      (r.employment_type === null || r.employment_type === employmentType),
  );

  // Company rule overrides the group rule for the same category + type.
  const byKey = new Map<string, RequiredDocumentRuleRow>();
  for (const rule of applicable) {
    const key = `${rule.category_id}|${rule.employment_type ?? "*"}`;
    const existing = byKey.get(key);
    if (!existing || (existing.company_id === null && rule.company_id !== null)) {
      byKey.set(key, rule);
    }
  }

  // One entry per category: prefer type-specific, then company-specific.
  const specificity = (r: RequiredDocumentRuleRow) =>
    (r.employment_type ? 2 : 0) + (r.company_id ? 1 : 0);
  const byCategory = new Map<string, RequiredDocumentRuleRow>();
  for (const rule of byKey.values()) {
    const existing = byCategory.get(rule.category_id);
    if (!existing || specificity(rule) > specificity(existing)) {
      byCategory.set(rule.category_id, rule);
    }
  }
  return [...byCategory.values()];
}

function checklistStatusOf(docs: DocumentRow[]): ChecklistStatus {
  if (docs.length === 0) return "missing";
  const rank: Record<Exclude<ChecklistStatus, "missing">, number> = {
    provided: 3,
    expiring: 2,
    expired: 1,
  };
  let best: Exclude<ChecklistStatus, "missing"> = "expired";
  for (const doc of docs) {
    const status = expiryStatusOf(doc.expiry_date) ?? "provided";
    if (rank[status] > rank[best]) best = status;
    if (best === "provided") break;
  }
  return best;
}

/**
 * Load everything both documents pages need for one employee. Every read
 * goes through the caller's client, so RLS decides what is visible —
 * restricted categories simply yield no rows.
 */
export async function fetchEmployeeDocumentData(
  employee: { id: string; company_id: string; employment_type: string },
  viewer: { canManage: boolean; isSelf: boolean },
): Promise<EmployeeDocumentData> {
  const supabase = await getServerSupabase();

  const [categoriesRes, documentsRes, rulesRes] = await Promise.all([
    supabase.from("document_categories").select("*").order("name"),
    supabase
      .from("documents")
      .select("*")
      .eq("employee_id", employee.id)
      .order("created_at", { ascending: false }),
    supabase
      .from("required_document_rules")
      .select("*")
      .or(`company_id.is.null,company_id.eq.${employee.company_id}`),
  ]);

  const categories: DocumentCategoryRow[] = categoriesRes.data ?? [];
  const documents: DocumentRow[] = documentsRes.data ?? [];
  const rules: RequiredDocumentRuleRow[] = rulesRes.data ?? [];
  const categoryById = new Map(categories.map((c) => [c.id, c]));

  // Versions for the version dialogs (storage paths intentionally omitted).
  const docIds = documents.map((d) => d.id);
  const versionRows =
    docIds.length > 0
      ? ((
          await supabase
            .from("document_versions")
            .select(
              "id, document_id, version_no, file_name, size_bytes, note, uploaded_by, uploaded_at",
            )
            .in("document_id", docIds)
            .order("version_no", { ascending: false })
        ).data ?? [])
      : [];

  // Uploader display names (best effort — profiles are RLS-filtered too).
  const uploaderIds = [
    ...new Set(
      versionRows
        .map((v) => v.uploaded_by)
        .filter((v): v is string => Boolean(v)),
    ),
  ];
  const uploaderNames = new Map<string, string>();
  if (uploaderIds.length > 0) {
    const { data: profiles } = await supabase
      .from("profiles")
      .select("id, full_name")
      .in("id", uploaderIds);
    for (const p of profiles ?? []) uploaderNames.set(p.id, p.full_name);
  }

  const versionsByDocument = new Map<string, DocumentVersionView[]>();
  for (const v of versionRows) {
    const view: DocumentVersionView = {
      id: v.id,
      versionNo: v.version_no,
      fileName: v.file_name,
      sizeBytes: v.size_bytes,
      note: v.note,
      uploadedBy: v.uploaded_by
        ? (uploaderNames.get(v.uploaded_by) ?? "Unknown user")
        : "Unknown user",
      uploadedAt: formatTimestamp(v.uploaded_at),
    };
    const list = versionsByDocument.get(v.document_id);
    if (list) list.push(view);
    else versionsByDocument.set(v.document_id, [view]);
  }

  const toView = (doc: DocumentRow): DocumentView => {
    const category = categoryById.get(doc.category_id);
    const versions = versionsByDocument.get(doc.id) ?? [];
    const latest = versions[0] ?? null;
    return {
      id: doc.id,
      title: doc.title,
      status: doc.status === "archived" ? "archived" : "active",
      categoryId: doc.category_id,
      categoryName: category?.name ?? "Uncategorised",
      currentVersion: doc.current_version,
      currentVersionId: latest?.id ?? null,
      expiryLabel: doc.expiry_date ? formatDateOnly(doc.expiry_date) : null,
      expiryStatus: expiryStatusOf(doc.expiry_date),
      uploadedAt: latest?.uploadedAt ?? formatTimestamp(doc.created_at),
      canAddVersion:
        doc.status === "active" &&
        (viewer.canManage ||
          (viewer.isSelf && Boolean(category?.employee_can_upload))),
      versions,
    };
  };

  const activeDocs = documents.filter((d) => d.status === "active");
  const archivedDocs = documents.filter((d) => d.status === "archived");

  // Active documents grouped by category, in category-name order.
  const groups: CategoryGroup[] = [];
  for (const category of categories) {
    const docs = activeDocs.filter((d) => d.category_id === category.id);
    if (docs.length === 0) continue;
    groups.push({
      categoryId: category.id,
      categoryName: category.name,
      documents: docs.map(toView),
    });
  }
  // Documents whose category row is not visible/known still get listed.
  const orphaned = activeDocs.filter((d) => !categoryById.has(d.category_id));
  if (orphaned.length > 0) {
    groups.push({
      categoryId: "uncategorised",
      categoryName: "Other",
      documents: orphaned.map(toView),
    });
  }

  // Required-documents checklist.
  const checklist: ChecklistItem[] = resolveRequiredRules(
    rules,
    employee.company_id,
    employee.employment_type,
  )
    .map((rule) => {
      const category = categoryById.get(rule.category_id);
      if (!category) return null;
      return {
        categoryId: rule.category_id,
        categoryName: category.name,
        isMandatory: rule.is_mandatory,
        status: checklistStatusOf(
          activeDocs.filter((d) => d.category_id === rule.category_id),
        ),
      } satisfies ChecklistItem;
    })
    .filter((item): item is ChecklistItem => item !== null)
    .sort((a, b) => a.categoryName.localeCompare(b.categoryName));

  // Upload targets: managers may file anything; employees only categories
  // flagged for self-upload. Everyone else gets no upload affordance.
  const uploadable = viewer.canManage
    ? categories
    : viewer.isSelf
      ? categories.filter((c) => c.employee_can_upload)
      : [];
  const uploadCategories: UploadCategory[] = uploadable.map((c) => ({
    id: c.id,
    name: c.name,
    requiresExpiry: c.requires_expiry,
  }));

  return {
    groups,
    archived: archivedDocs.map(toView),
    checklist,
    uploadCategories,
  };
}

/**
 * Last 20 access-log entries across an employee's documents. The RLS policy
 * on document_access_logs already restricts reads to documents.manage
 * holders (or audit.read); callers additionally gate the UI.
 */
export async function fetchAccessTrail(
  employeeId: string,
): Promise<AccessLogView[]> {
  const supabase = await getServerSupabase();

  const { data: docs } = await supabase
    .from("documents")
    .select("id, title")
    .eq("employee_id", employeeId);
  if (!docs || docs.length === 0) return [];

  const { data: logs } = await supabase
    .from("document_access_logs")
    .select("id, document_id, action, user_id, occurred_at")
    .in(
      "document_id",
      docs.map((d) => d.id),
    )
    .order("occurred_at", { ascending: false })
    .limit(20);
  if (!logs || logs.length === 0) return [];

  const userIds = [
    ...new Set(logs.map((l) => l.user_id).filter((v): v is string => Boolean(v))),
  ];
  const userNames = new Map<string, string>();
  if (userIds.length > 0) {
    const { data: profiles } = await supabase
      .from("profiles")
      .select("id, full_name")
      .in("id", userIds);
    for (const p of profiles ?? []) userNames.set(p.id, p.full_name);
  }

  const titles = new Map(docs.map((d) => [d.id, d.title]));
  return logs.map((l) => ({
    id: l.id,
    action: l.action,
    documentTitle: titles.get(l.document_id) ?? "—",
    userName: l.user_id
      ? (userNames.get(l.user_id) ?? "Unknown user")
      : "System",
    occurredAt: formatTimestamp(l.occurred_at),
  }));
}
