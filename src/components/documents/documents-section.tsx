import { Badge } from "@/components/ui/badge";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { EmptyState } from "@/components/shell/page-header";
import {
  AddVersionDialog,
  ArchiveDocumentButton,
  VersionsDialog,
  ViewDownloadButtons,
} from "@/components/documents/document-actions";
import { UploadDocumentDialog } from "@/components/documents/upload-document-dialog";
import type {
  AccessLogView,
  CategoryGroup,
  ChecklistItem,
  ChecklistStatus,
  DocumentView,
  UploadCategory,
} from "@/components/documents/types";

/**
 * Shared documents UI: required-documents checklist, active documents
 * grouped by category, archived documents, and (for managers) the access
 * trail. Rendered on the server from client-safe view models — storage
 * paths never reach this component.
 */

const CHECKLIST_BADGES: Record<
  ChecklistStatus,
  { label: string; variant: "default" | "secondary" | "destructive" }
> = {
  provided: { label: "Provided", variant: "default" },
  missing: { label: "Missing", variant: "destructive" },
  expiring: { label: "Expiring ≤ 30 days", variant: "secondary" },
  expired: { label: "Expired", variant: "destructive" },
};

function ExpiryBadge({ doc }: { doc: DocumentView }) {
  if (!doc.expiryLabel) return null;
  if (doc.expiryStatus === "expired") {
    return <Badge variant="destructive">Expired {doc.expiryLabel}</Badge>;
  }
  if (doc.expiryStatus === "expiring") {
    return <Badge variant="secondary">Expires {doc.expiryLabel}</Badge>;
  }
  return (
    <span className="text-xs text-muted-foreground">
      Expires {doc.expiryLabel}
    </span>
  );
}

function DocumentRow({
  doc,
  canManage,
}: {
  doc: DocumentView;
  canManage: boolean;
}) {
  return (
    <li className="flex flex-col gap-2 px-4 py-3 sm:flex-row sm:items-center sm:justify-between">
      <div className="min-w-0">
        <div className="flex flex-wrap items-center gap-2">
          <p className="truncate text-sm font-medium">{doc.title}</p>
          <ExpiryBadge doc={doc} />
        </div>
        <p className="mt-0.5 text-xs text-muted-foreground">
          v{doc.currentVersion} · {doc.versions.length} version
          {doc.versions.length === 1 ? "" : "s"} · Uploaded {doc.uploadedAt}
        </p>
      </div>
      <div className="flex shrink-0 items-center gap-1">
        <ViewDownloadButtons versionId={doc.currentVersionId} label={doc.title} />
        <VersionsDialog title={doc.title} versions={doc.versions} />
        {doc.canAddVersion ? (
          <AddVersionDialog documentId={doc.id} title={doc.title} />
        ) : null}
        {canManage ? (
          <ArchiveDocumentButton
            documentId={doc.id}
            title={doc.title}
            archived={doc.status === "archived"}
          />
        ) : null}
      </div>
    </li>
  );
}

export function DocumentsSection({
  employeeId,
  heading,
  description,
  groups,
  archived,
  checklist,
  uploadCategories,
  canManage,
  accessTrail,
  showUpload = true,
}: {
  employeeId: string;
  heading?: string;
  description?: string;
  groups: CategoryGroup[];
  archived: DocumentView[];
  checklist: ChecklistItem[];
  uploadCategories: UploadCategory[];
  canManage: boolean;
  /** Only passed for documents.manage viewers; null/undefined hides the card. */
  accessTrail?: AccessLogView[] | null;
  /** Set false when the page places the upload button elsewhere (e.g. PageHeader). */
  showUpload?: boolean;
}) {
  const canUpload = uploadCategories.length > 0;

  return (
    <div className="grid gap-6">
      {heading || (showUpload && canUpload) ? (
        <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
          <div>
            {heading ? (
              <h2 className="text-lg font-semibold tracking-tight">{heading}</h2>
            ) : null}
            {description ? (
              <p className="mt-0.5 text-sm text-muted-foreground">
                {description}
              </p>
            ) : null}
          </div>
          {showUpload ? (
            <UploadDocumentDialog
              employeeId={employeeId}
              categories={uploadCategories}
            />
          ) : null}
        </div>
      ) : null}

      {/* Required-documents checklist */}
      {checklist.length > 0 ? (
        <Card>
          <CardHeader>
            <CardTitle>Required documents</CardTitle>
            <CardDescription>
              What this employment type must have on file, and its current
              state.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <ul className="grid gap-2 sm:grid-cols-2">
              {checklist.map((item) => {
                const badge = CHECKLIST_BADGES[item.status];
                return (
                  <li
                    key={item.categoryId}
                    className="flex items-center justify-between gap-2 rounded-lg border px-3 py-2"
                  >
                    <span className="min-w-0 truncate text-sm">
                      {item.categoryName}
                      {!item.isMandatory ? (
                        <span className="text-muted-foreground"> (optional)</span>
                      ) : null}
                    </span>
                    <Badge variant={badge.variant}>{badge.label}</Badge>
                  </li>
                );
              })}
            </ul>
          </CardContent>
        </Card>
      ) : null}

      {/* Active documents grouped by category */}
      {groups.length === 0 ? (
        <EmptyState
          title="No documents yet"
          description={
            canUpload
              ? "Upload the first document using the Upload document button."
              : "No documents are visible to your account."
          }
        />
      ) : (
        groups.map((group) => (
          <Card key={group.categoryId}>
            <CardHeader>
              <CardTitle>{group.categoryName}</CardTitle>
              <CardDescription>
                {group.documents.length} document
                {group.documents.length === 1 ? "" : "s"}
              </CardDescription>
            </CardHeader>
            <CardContent className="p-0">
              <ul className="divide-y border-t">
                {group.documents.map((doc) => (
                  <DocumentRow key={doc.id} doc={doc} canManage={canManage} />
                ))}
              </ul>
            </CardContent>
          </Card>
        ))
      )}

      {/* Archived documents, collapsed by default */}
      {archived.length > 0 ? (
        <details className="rounded-lg border">
          <summary className="cursor-pointer select-none px-4 py-3 text-sm font-medium">
            Archived documents ({archived.length})
          </summary>
          <ul className="divide-y border-t">
            {archived.map((doc) => (
              <li
                key={doc.id}
                className="flex flex-col gap-2 px-4 py-3 sm:flex-row sm:items-center sm:justify-between"
              >
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <p className="truncate text-sm font-medium">{doc.title}</p>
                    <Badge variant="outline">{doc.categoryName}</Badge>
                  </div>
                  <p className="mt-0.5 text-xs text-muted-foreground">
                    v{doc.currentVersion} · Uploaded {doc.uploadedAt}
                  </p>
                </div>
                <div className="flex shrink-0 items-center gap-1">
                  <ViewDownloadButtons
                    versionId={doc.currentVersionId}
                    label={doc.title}
                  />
                  <VersionsDialog title={doc.title} versions={doc.versions} />
                  {canManage ? (
                    <ArchiveDocumentButton
                      documentId={doc.id}
                      title={doc.title}
                      archived
                    />
                  ) : null}
                </div>
              </li>
            ))}
          </ul>
        </details>
      ) : null}

      {/* Access trail — documents.manage viewers only */}
      {accessTrail ? (
        <Card>
          <CardHeader>
            <CardTitle>Access trail</CardTitle>
            <CardDescription>
              The last 20 recorded events across this employee&apos;s
              documents.
            </CardDescription>
          </CardHeader>
          <CardContent>
            {accessTrail.length === 0 ? (
              <p className="text-sm text-muted-foreground">
                No document access has been recorded yet.
              </p>
            ) : (
              <div className="overflow-x-auto rounded-lg border">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Action</TableHead>
                      <TableHead>Document</TableHead>
                      <TableHead>User</TableHead>
                      <TableHead>When</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {accessTrail.map((log) => (
                      <TableRow key={log.id}>
                        <TableCell className="capitalize">
                          {log.action.replaceAll("_", " ")}
                        </TableCell>
                        <TableCell className="max-w-56 truncate">
                          {log.documentTitle}
                        </TableCell>
                        <TableCell className="text-muted-foreground">
                          {log.userName}
                        </TableCell>
                        <TableCell className="whitespace-nowrap text-muted-foreground">
                          {log.occurredAt}
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </div>
            )}
          </CardContent>
        </Card>
      ) : null}
    </div>
  );
}
