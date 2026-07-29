import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";

import { getAccessContext } from "@/lib/permissions";
import { PERMISSIONS } from "@/lib/permissions/keys";
import { getServerSupabase } from "@/lib/database/server";
import { employeeDisplayName } from "@/domains/employees/queries";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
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
import { PageHeader } from "@/components/shell/page-header";
import {
  categoryLabel,
  formatDateTime,
  letterStatusStyle,
  mergeFieldLabel,
  mergeValueEntries,
} from "@/domains/letters/format";
import {
  IssueLetterControls,
  PrintLetterButton,
  VoidLetterDialog,
} from "./letter-controls";

export const metadata: Metadata = { title: "Letter" };

const UUID_PATTERN =
  /^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$/;

/**
 * Print rules. Only the letter itself goes on the page: the navigation, the
 * page furniture and every control are hidden, so what comes out of the printer
 * is what the recipient reads.
 */
const PRINT_CSS = `
@media print {
  @page { margin: 20mm; }
  html, body { height: auto !important; background: #fff !important; }
  body * { visibility: hidden !important; }
  aside, header, [data-print-hide] { display: none !important; }
  #letter-print-area,
  #letter-print-area * {
    visibility: visible !important;
    color: #000 !important;
    background: transparent !important;
    border-color: #d4d4d4 !important;
    box-shadow: none !important;
  }
  #letter-print-area {
    position: absolute !important;
    top: 0 !important;
    left: 0 !important;
    width: 100% !important;
    max-width: none !important;
    padding: 0 !important;
    border: 0 !important;
  }
}
`;

export default async function LetterPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  // The letter row is the boundary. Row-level security admits the letter and
  // issue permission holders, and the employee themselves once it is issued.
  const ctx = await getAccessContext();
  if (!UUID_PATTERN.test(id)) notFound();

  const supabase = await getServerSupabase();
  const { data: letter } = await supabase
    .from("generated_letters")
    .select("*")
    .eq("id", id)
    .maybeSingle();
  if (!letter) notFound();

  const canIssue = ctx.permissions.has(PERMISSIONS.LETTERS_ISSUE);
  const canGenerate = ctx.permissions.has(PERMISSIONS.LETTERS_GENERATE);

  const { data: version } = await supabase
    .from("letter_template_versions")
    .select("id, template_id, version_number, status, allowed_fields")
    .eq("id", letter.template_version_id)
    .maybeSingle();

  const [{ data: template }, { data: employee }, { data: actors }] =
    await Promise.all([
      version
        ? supabase
            .from("letter_templates")
            .select("id, code, name, category, discloses_compensation")
            .eq("id", version.template_id)
            .maybeSingle()
        : Promise.resolve({ data: null }),
      supabase
        .from("employees")
        .select("id, first_name, surname, preferred_name, employee_number")
        .eq("id", letter.employee_id)
        .maybeSingle(),
      supabase
        .from("profiles")
        .select("id, full_name")
        .in(
          "id",
          [letter.requested_by, letter.approved_by, letter.issued_by].filter(
            (value): value is string => value !== null,
          ),
        ),
    ]);

  const actorNameById = new Map(
    (actors ?? []).map((actor) => [actor.id, actor.full_name]),
  );
  const actorName = (userId: string | null): string =>
    userId ? (actorNameById.get(userId) ?? "another user") : "—";

  const status = letterStatusStyle(letter.status);
  const employeeName = employee
    ? employeeDisplayName(employee)
    : "Not visible to you";
  const mergeValues = mergeValueEntries(letter.merge_values);
  const issued = letter.status === "issued";
  const isVoid = letter.status === "void";
  const canVoid = (canIssue || canGenerate) && !isVoid;

  return (
    <div>
      <style>{PRINT_CSS}</style>

      <div data-print-hide>
        <PageHeader
          title={letter.subject ?? template?.name ?? "Letter"}
          description={`${employeeName}${
            template ? ` · ${template.code} — ${template.name}` : ""
          }${version ? ` · version ${version.version_number}` : ""}`}
        >
          <Button asChild variant="ghost">
            <Link href="/letters">← All letters</Link>
          </Button>
        </PageHeader>

        <div className="mb-4 flex flex-wrap items-center gap-2">
          <Badge variant={status.variant} className={status.className}>
            {status.label}
          </Badge>
          {template ? (
            <Badge variant="outline">{categoryLabel(template.category)}</Badge>
          ) : null}
          {template?.discloses_compensation ? (
            <Badge variant="destructive">States pay</Badge>
          ) : null}
          {letter.reference ? (
            <Badge variant="outline">{letter.reference}</Badge>
          ) : null}
          <span className="text-sm text-muted-foreground">
            Generated {formatDateTime(letter.created_at)} by{" "}
            {actorName(letter.requested_by)}
          </span>
        </div>

        <div className="mb-6 flex flex-wrap gap-2">
          <PrintLetterButton />
          {canIssue && !isVoid ? (
            <IssueLetterControls letterId={letter.id} status={letter.status} />
          ) : null}
          {canVoid ? (
            <VoidLetterDialog letterId={letter.id} issued={issued} />
          ) : null}
        </div>

        {isVoid ? (
          <div
            role="alert"
            className="mb-6 rounded-md border border-destructive/30 bg-destructive/10 px-3 py-2 text-sm text-destructive"
          >
            This letter has been voided. It is kept on the record as it was
            written.
            {letter.void_reason ? ` Reason: ${letter.void_reason}` : ""}
          </div>
        ) : null}
      </div>

      <div className="grid gap-6">
        {/* The letter, exactly as stored */}
        <Card id="letter-print-area">
          <CardHeader data-print-hide>
            <CardTitle>The letter</CardTitle>
            <CardDescription>
              This is the text stored when the letter was generated. It is shown
              as it was issued and never re-rendered from the template — the
              template may have changed since, and the recipient holds this
              wording.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <article className="mx-auto max-w-3xl">
              {letter.subject ? (
                <h2 className="mb-4 text-base font-semibold">
                  {letter.subject}
                </h2>
              ) : null}
              <div className="text-sm leading-relaxed whitespace-pre-wrap">
                {letter.rendered_body}
              </div>
              {isVoid ? (
                <p className="mt-6 border-t pt-3 text-sm font-medium">
                  VOID — this letter has been withdrawn and should not be relied
                  upon.
                </p>
              ) : null}
            </article>
          </CardContent>
        </Card>

        <Card data-print-hide>
          <CardHeader>
            <CardTitle>How it was made</CardTitle>
            <CardDescription>
              The merge values the database assembled from the employee record,
              using only the fields this template version declares.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <div className="grid gap-4">
              <dl className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                <div className="rounded-md border p-3">
                  <dt className="text-xs text-muted-foreground">Employee</dt>
                  <dd className="mt-0.5 text-sm">{employeeName}</dd>
                </div>
                <div className="rounded-md border p-3">
                  <dt className="text-xs text-muted-foreground">Addressed to</dt>
                  <dd className="mt-0.5 text-sm">
                    {letter.addressed_to ?? "To whom it may concern"}
                  </dd>
                </div>
                <div className="rounded-md border p-3">
                  <dt className="text-xs text-muted-foreground">Purpose</dt>
                  <dd className="mt-0.5 text-sm">
                    {letter.purpose ?? "Not recorded"}
                  </dd>
                </div>
                <div className="rounded-md border p-3">
                  <dt className="text-xs text-muted-foreground">
                    Template version
                  </dt>
                  <dd className="mt-0.5 text-sm">
                    {version
                      ? `Version ${version.version_number} (${version.status})`
                      : "Not visible to you"}
                  </dd>
                </div>
              </dl>

              {mergeValues.length === 0 ? (
                <p className="text-sm text-muted-foreground">
                  No merge values were stored with this letter.
                </p>
              ) : (
                <div className="overflow-x-auto rounded-lg border">
                  <Table>
                    <TableHeader>
                      <TableRow>
                        <TableHead>Field</TableHead>
                        <TableHead>Placeholder</TableHead>
                        <TableHead>Value used</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {mergeValues.map((entry) => (
                        <TableRow key={entry.field}>
                          <TableCell>{mergeFieldLabel(entry.field)}</TableCell>
                          <TableCell className="font-mono text-xs text-muted-foreground">
                            {`{{${entry.field}}}`}
                          </TableCell>
                          <TableCell>
                            {entry.value === "" ? (
                              <span className="text-muted-foreground">
                                (empty)
                              </span>
                            ) : (
                              entry.value
                            )}
                          </TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                </div>
              )}

              <ol className="grid gap-3">
                <li className="text-sm">
                  <span className="font-medium">Generated</span>{" "}
                  <span className="text-muted-foreground">
                    {formatDateTime(letter.created_at)} by{" "}
                    {actorName(letter.requested_by)}
                  </span>
                </li>
                {letter.approved_at ? (
                  <li className="text-sm">
                    <span className="font-medium">Approved</span>{" "}
                    <span className="text-muted-foreground">
                      {formatDateTime(letter.approved_at)} by{" "}
                      {actorName(letter.approved_by)}
                    </span>
                  </li>
                ) : null}
                {letter.issued_at ? (
                  <li className="text-sm">
                    <span className="font-medium">Issued</span>{" "}
                    <span className="text-muted-foreground">
                      {formatDateTime(letter.issued_at)} by{" "}
                      {actorName(letter.issued_by)}
                    </span>
                  </li>
                ) : null}
                {isVoid ? (
                  <li className="text-sm">
                    <span className="font-medium">Voided</span>{" "}
                    <span className="text-muted-foreground">
                      {letter.void_reason ?? "No reason recorded"}
                    </span>
                  </li>
                ) : null}
              </ol>
            </div>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
