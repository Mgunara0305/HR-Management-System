import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";

import { requirePermission } from "@/lib/permissions";
import { PERMISSIONS } from "@/lib/permissions/keys";
import { getServerSupabase } from "@/lib/database/server";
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
  MERGE_FIELDS,
  categoryLabel,
  extraFields,
  formatDateTime,
  isStandardMergeField,
  plural,
  undeclaredPlaceholders,
  versionStatusStyle,
} from "@/domains/letters/format";
import {
  ApproveVersionDialog,
  TemplateSettingsDialog,
  VersionEditorDialog,
} from "./template-actions";

export const metadata: Metadata = { title: "Letter template" };

const UUID_PATTERN =
  /^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$/;

export default async function LetterTemplatePage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  await requirePermission(PERMISSIONS.LETTERS_CONFIGURE);
  if (!UUID_PATTERN.test(id)) notFound();

  const supabase = await getServerSupabase();
  const { data: template } = await supabase
    .from("letter_templates")
    .select("*")
    .eq("id", id)
    .maybeSingle();
  if (!template) notFound();

  const { data: versions } = await supabase
    .from("letter_template_versions")
    .select("*")
    .eq("template_id", template.id)
    .order("version_number", { ascending: false });

  const versionRows = versions ?? [];
  const versionIds = versionRows.map((version) => version.id);

  const [{ data: letters }, { data: actors }] = await Promise.all([
    versionIds.length
      ? supabase
          .from("generated_letters")
          .select("id, template_version_id")
          .in("template_version_id", versionIds)
      : Promise.resolve({ data: [] }),
    versionRows.length
      ? supabase
          .from("profiles")
          .select("id, full_name")
          .in(
            "id",
            [
              ...new Set(
                versionRows
                  .flatMap((version) => [version.created_by, version.approved_by])
                  .filter((value): value is string => value !== null),
              ),
            ],
          )
      : Promise.resolve({ data: [] }),
  ]);

  const letterCountByVersion = new Map<string, number>();
  for (const letter of letters ?? []) {
    letterCountByVersion.set(
      letter.template_version_id,
      (letterCountByVersion.get(letter.template_version_id) ?? 0) + 1,
    );
  }
  const actorNameById = new Map(
    (actors ?? []).map((actor) => [actor.id, actor.full_name]),
  );
  const actorName = (userId: string | null): string =>
    userId ? (actorNameById.get(userId) ?? "another user") : "—";

  const approved = versionRows.find((version) => version.status === "approved");
  const draft = versionRows.find((version) => version.status === "draft");

  return (
    <div>
      <PageHeader
        title={template.name}
        description={`${template.code} · ${categoryLabel(template.category)}${
          template.company_id === null ? " · group template" : ""
        }${template.description ? ` · ${template.description}` : ""}`}
      >
        <Button asChild variant="ghost">
          <Link href="/letters">← All letters</Link>
        </Button>
      </PageHeader>

      <div className="mb-4 flex flex-wrap items-center gap-2">
        {approved ? (
          <Badge
            variant={versionStatusStyle("approved").variant}
            className={versionStatusStyle("approved").className}
          >
            Version {approved.version_number} in use
          </Badge>
        ) : (
          <Badge variant="outline">No approved version — cannot be used</Badge>
        )}
        {template.discloses_compensation ? (
          <Badge variant="destructive">States pay</Badge>
        ) : null}
        {template.requires_approval_to_issue ? (
          <Badge variant="outline">Approval needed before issue</Badge>
        ) : null}
        {template.is_archived ? <Badge variant="secondary">Archived</Badge> : null}
      </div>

      <div className="mb-6 flex flex-wrap gap-2">
        <TemplateSettingsDialog
          template={{
            id: template.id,
            company_id: template.company_id,
            code: template.code,
            name: template.name,
            description: template.description,
            category: template.category,
            discloses_compensation: template.discloses_compensation,
            requires_approval_to_issue: template.requires_approval_to_issue,
            is_archived: template.is_archived,
          }}
        />
        {draft ? null : (
          <VersionEditorDialog
            templateId={template.id}
            version={null}
            triggerLabel="New version"
          />
        )}
      </div>

      <div className="grid gap-6">
        <Card>
          <CardHeader>
            <CardTitle>Versions</CardTitle>
            <CardDescription>
              Only an approved version can generate a letter, and only one
              version is approved at a time. An approved version cannot be
              edited — the letters already generated from it say what they say,
              and changing the text underneath them would make the record
              disagree with the paper.
            </CardDescription>
          </CardHeader>
          <CardContent>
            {versionRows.length === 0 ? (
              <p className="text-sm text-muted-foreground">
                No version has been written yet. A template without an approved
                version cannot produce a letter.
              </p>
            ) : (
              <div className="grid gap-4">
                {versionRows.map((version) => {
                  const status = versionStatusStyle(version.status);
                  const undeclared = undeclaredPlaceholders(
                    version.body,
                    version.subject,
                    version.allowed_fields,
                  );
                  const typedFields = extraFields(version.allowed_fields);
                  const generated = letterCountByVersion.get(version.id) ?? 0;

                  return (
                    <section key={version.id} className="rounded-lg border p-3">
                      <div className="flex flex-wrap items-start justify-between gap-2">
                        <div className="min-w-0">
                          <p className="text-sm font-medium">
                            Version {version.version_number}
                          </p>
                          <p className="text-xs text-muted-foreground">
                            Written {formatDateTime(version.created_at)} by{" "}
                            {actorName(version.created_by)}
                            {version.approved_at
                              ? ` · approved ${formatDateTime(
                                  version.approved_at,
                                )} by ${actorName(version.approved_by)}`
                              : ""}
                            {generated > 0
                              ? ` · ${plural(generated, "letter")} generated from it`
                              : ""}
                          </p>
                        </div>
                        <div className="flex shrink-0 flex-wrap items-center gap-2">
                          <Badge
                            variant={status.variant}
                            className={status.className}
                          >
                            {status.label}
                          </Badge>
                          {version.status === "draft" ? (
                            <>
                              <VersionEditorDialog
                                templateId={template.id}
                                version={{
                                  id: version.id,
                                  subject: version.subject,
                                  body: version.body,
                                  allowed_fields: version.allowed_fields,
                                  notes: version.notes,
                                }}
                                triggerLabel="Edit draft"
                                triggerVariant="outline"
                              />
                              <ApproveVersionDialog
                                versionId={version.id}
                                versionNumber={version.version_number}
                                supersedes={approved?.version_number ?? null}
                              />
                            </>
                          ) : null}
                        </div>
                      </div>

                      {version.subject ? (
                        <p className="mt-3 text-sm">
                          <span className="text-muted-foreground">
                            Subject:{" "}
                          </span>
                          <span className="font-mono text-xs">
                            {version.subject}
                          </span>
                        </p>
                      ) : null}

                      <pre className="mt-2 max-h-72 overflow-auto rounded-md border bg-muted/30 p-3 font-mono text-xs whitespace-pre-wrap">
                        {version.body}
                      </pre>

                      <div className="mt-3 flex flex-wrap gap-1.5">
                        {version.allowed_fields.length === 0 ? (
                          <span className="text-xs text-muted-foreground">
                            No merge fields declared — nothing in this text is
                            substituted.
                          </span>
                        ) : (
                          version.allowed_fields.map((name) => (
                            <Badge
                              key={name}
                              variant={
                                isStandardMergeField(name)
                                  ? "secondary"
                                  : "outline"
                              }
                              className="font-mono text-xs font-normal"
                            >
                              {`{{${name}}}`}
                            </Badge>
                          ))
                        )}
                      </div>

                      {typedFields.length > 0 ? (
                        <p className="mt-2 text-xs text-muted-foreground">
                          {plural(typedFields.length, "declared field")} the
                          database has no rule for, so whoever generates the
                          letter has to type{" "}
                          {typedFields.length === 1 ? "its value" : "their values"}
                          : {typedFields.join(", ")}.
                        </p>
                      ) : null}

                      {undeclared.length > 0 ? (
                        <p
                          role="alert"
                          className="mt-2 rounded-md border border-amber-300 bg-amber-50 px-3 py-2 text-xs text-amber-900 dark:border-amber-900 dark:bg-amber-950 dark:text-amber-200"
                        >
                          {undeclared.length === 1
                            ? "This placeholder is"
                            : "These placeholders are"}{" "}
                          used but not declared, so{" "}
                          {undeclared.length === 1 ? "it is" : "they are"} not
                          substituted and{" "}
                          {undeclared.length === 1 ? "appears" : "appear"} in the
                          letter exactly as written:{" "}
                          <span className="font-mono">
                            {undeclared.map((name) => `{{${name}}}`).join(" ")}
                          </span>
                        </p>
                      ) : null}

                      {version.notes ? (
                        <p className="mt-2 text-xs text-muted-foreground">
                          {version.notes}
                        </p>
                      ) : null}
                    </section>
                  );
                })}
              </div>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Merge fields</CardTitle>
            <CardDescription>
              The fields the database knows how to fill from the employee
              record. A version declares which of them it may use. A placeholder
              for a field the version has not declared is not substituted: it is
              left in the letter as{" "}
              <span className="font-mono">{"{{field}}"}</span> and the recipient
              sees it, which is deliberate — a template reaching for something it
              may not use should be obviously wrong, not quietly produce an
              empty sentence.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <div className="overflow-x-auto rounded-lg border">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Placeholder</TableHead>
                    <TableHead>Field</TableHead>
                    <TableHead>What it is filled with</TableHead>
                    <TableHead>Declared here</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {MERGE_FIELDS.map((mergeField) => {
                    const declaredByApproved =
                      approved?.allowed_fields.includes(mergeField.name) ?? false;
                    return (
                      <TableRow key={mergeField.name}>
                        <TableCell className="font-mono text-xs whitespace-nowrap">
                          {`{{${mergeField.name}}}`}
                        </TableCell>
                        <TableCell className="whitespace-nowrap">
                          {mergeField.label}
                          {mergeField.disclosesCompensation ? (
                            <span className="block text-xs text-muted-foreground">
                              needs the compensation flag
                            </span>
                          ) : null}
                        </TableCell>
                        <TableCell className="text-sm text-muted-foreground">
                          {mergeField.description}
                        </TableCell>
                        <TableCell>
                          {approved ? (
                            declaredByApproved ? (
                              <Badge variant="secondary">Declared</Badge>
                            ) : (
                              <span className="text-sm text-muted-foreground">
                                Not declared
                              </span>
                            )
                          ) : (
                            <span className="text-sm text-muted-foreground">
                              No approved version
                            </span>
                          )}
                        </TableCell>
                      </TableRow>
                    );
                  })}
                </TableBody>
              </Table>
            </div>
            {template.discloses_compensation ? (
              <p className="mt-3 text-sm text-muted-foreground">
                This template is marked as stating pay, so the salary fields are
                filled — and the database refuses to generate it at all for
                anyone without the compensation permission.
              </p>
            ) : (
              <p className="mt-3 text-sm text-muted-foreground">
                This template is not marked as stating pay, so the salary fields
                are left empty even if a version declares them. Marking it is
                what makes the compensation permission apply.
              </p>
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
