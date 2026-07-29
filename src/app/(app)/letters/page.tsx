import type { Metadata } from "next";
import Link from "next/link";

import { requirePermission } from "@/lib/permissions";
import { PERMISSIONS } from "@/lib/permissions/keys";
import { getActiveCompany } from "@/lib/company-context";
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
import { EmptyState, PageHeader } from "@/components/shell/page-header";
import {
  categoryLabel,
  extraFields,
  formatDate,
  formatDateTime,
  letterStatusStyle,
  plural,
} from "@/domains/letters/format";
import {
  GenerateLetterDialog,
  type EmployeeOption,
  type GenerateTemplateOption,
} from "./letter-actions";

export const metadata: Metadata = { title: "Letters" };

const DESCRIPTION =
  "Letters the organisation issues about its people, and the approved templates they come from.";

export default async function LettersPage() {
  const ctx = await requirePermission(PERMISSIONS.LETTERS_GENERATE);
  const activeCompany = await getActiveCompany(ctx);

  if (!activeCompany) {
    return (
      <div>
        <PageHeader title="Letters" description={DESCRIPTION} />
        <EmptyState
          title="No company selected"
          description="Your account has no company visibility yet. Contact your administrator."
        />
      </div>
    );
  }

  const canConfigure = ctx.permissions.has(PERMISSIONS.LETTERS_CONFIGURE);
  const canReadCompensation = ctx.permissions.has(
    PERMISSIONS.EMPLOYEES_READ_COMPENSATION,
  );
  const supabase = await getServerSupabase();

  const [{ data: templates }, { data: letters }, { data: employees }] =
    await Promise.all([
      supabase
        .from("letter_templates")
        .select("*")
        .or(`company_id.eq.${activeCompany.id},company_id.is.null`)
        .eq("is_archived", false)
        .order("name"),
      supabase
        .from("generated_letters")
        .select("*")
        .eq("company_id", activeCompany.id)
        .order("created_at", { ascending: false })
        .limit(25),
      supabase
        .from("employees")
        .select("id, first_name, surname, preferred_name, employee_number")
        .eq("company_id", activeCompany.id)
        .eq("record_status", "active")
        .order("surname")
        .limit(500),
    ]);

  const templateRows = templates ?? [];
  const letterRows = letters ?? [];
  const templateIds = templateRows.map((template) => template.id);
  const letterVersionIds = [
    ...new Set(letterRows.map((letter) => letter.template_version_id)),
  ];

  const [{ data: templateVersions }, { data: usedVersions }, { data: people }] =
    await Promise.all([
      templateIds.length
        ? supabase
            .from("letter_template_versions")
            .select(
              "id, template_id, version_number, status, allowed_fields, approved_at",
            )
            .in("template_id", templateIds)
        : Promise.resolve({ data: [] }),
      letterVersionIds.length
        ? supabase
            .from("letter_template_versions")
            .select(
              "id, template_id, version_number, status, allowed_fields, approved_at",
            )
            .in("id", letterVersionIds)
        : Promise.resolve({ data: [] }),
      letterRows.length
        ? supabase
            .from("employees")
            .select("id, first_name, surname, preferred_name, employee_number")
            .in(
              "id",
              [...new Set(letterRows.map((letter) => letter.employee_id))],
            )
        : Promise.resolve({ data: [] }),
    ]);

  const versionById = new Map(
    [...(templateVersions ?? []), ...(usedVersions ?? [])].map((version) => [
      version.id,
      version,
    ]),
  );
  const templateById = new Map(
    templateRows.map((template) => [template.id, template]),
  );
  const personById = new Map((people ?? []).map((person) => [person.id, person]));

  const approvedByTemplate = new Map(
    (templateVersions ?? [])
      .filter((version) => version.status === "approved")
      .map((version) => [version.template_id, version]),
  );

  const templateOptions: GenerateTemplateOption[] = templateRows
    .map((template) => {
      const version = approvedByTemplate.get(template.id);
      if (!version) return null;
      return {
        templateId: template.id,
        versionId: version.id,
        label: `${template.code} — ${template.name}`,
        versionNumber: version.version_number,
        disclosesCompensation: template.discloses_compensation,
        requiresApproval: template.requires_approval_to_issue,
        extraFields: extraFields(version.allowed_fields),
      };
    })
    .filter((option): option is GenerateTemplateOption => option !== null);

  const employeeOptions: EmployeeOption[] = (employees ?? []).map((employee) => ({
    id: employee.id,
    label: `${employeeDisplayName(employee)}${
      employee.employee_number ? ` (${employee.employee_number})` : ""
    }`,
  }));

  const compensationTemplates = templateRows.filter(
    (template) => template.discloses_compensation,
  );

  return (
    <div>
      <PageHeader title="Letters" description={DESCRIPTION}>
        <GenerateLetterDialog
          templates={templateOptions}
          employees={employeeOptions}
          canReadCompensation={canReadCompensation}
        />
      </PageHeader>

      <div className="grid gap-6">
        <Card>
          <CardHeader>
            <CardTitle>Templates</CardTitle>
            <CardDescription>
              A letter can only be generated from an approved version. A
              template without one is not usable yet.
              {compensationTemplates.length > 0
                ? ` ${plural(compensationTemplates.length, "template")} state pay, and the database refuses those to anyone without the compensation permission${
                    canReadCompensation ? " — which you hold" : " — which you do not hold"
                  }.`
                : ""}
            </CardDescription>
          </CardHeader>
          <CardContent>
            {templateRows.length === 0 ? (
              <EmptyState
                title="No letter templates"
                description={
                  canConfigure
                    ? "No template is available in this company. Templates are versioned and approved before they can be used."
                    : "No template is available in this company. Creating one needs the letter configuration permission."
                }
              />
            ) : (
              <div className="overflow-x-auto rounded-lg border">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Template</TableHead>
                      <TableHead>Category</TableHead>
                      <TableHead>Approved version</TableHead>
                      <TableHead>Discloses pay</TableHead>
                      <TableHead>Before issuing</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {templateRows.map((template) => {
                      const approved = approvedByTemplate.get(template.id);
                      return (
                        <TableRow key={template.id}>
                          <TableCell className="font-medium">
                            {canConfigure ? (
                              <Link
                                href={`/letters/templates/${template.id}`}
                                className="underline underline-offset-4"
                              >
                                {template.name}
                              </Link>
                            ) : (
                              template.name
                            )}
                            <span className="block font-mono text-xs font-normal text-muted-foreground">
                              {template.code}
                              {template.company_id === null
                                ? " · group template"
                                : ""}
                            </span>
                            {template.description ? (
                              <span className="block text-xs font-normal text-muted-foreground">
                                {template.description}
                              </span>
                            ) : null}
                          </TableCell>
                          <TableCell>
                            {categoryLabel(template.category)}
                          </TableCell>
                          <TableCell className="whitespace-nowrap">
                            {approved ? (
                              <>
                                Version {approved.version_number}
                                {approved.approved_at ? (
                                  <span className="block text-xs text-muted-foreground">
                                    approved {formatDate(approved.approved_at)}
                                  </span>
                                ) : null}
                              </>
                            ) : (
                              <span className="text-sm text-muted-foreground">
                                None — cannot be used
                              </span>
                            )}
                          </TableCell>
                          <TableCell>
                            {template.discloses_compensation ? (
                              <Badge variant="destructive">
                                States pay
                              </Badge>
                            ) : (
                              <span className="text-sm text-muted-foreground">
                                No
                              </span>
                            )}
                          </TableCell>
                          <TableCell>
                            {template.requires_approval_to_issue ? (
                              <Badge variant="outline">
                                Needs approval
                              </Badge>
                            ) : (
                              <span className="text-sm text-muted-foreground">
                                Approved on generation
                              </span>
                            )}
                          </TableCell>
                        </TableRow>
                      );
                    })}
                  </TableBody>
                </Table>
              </div>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Recently generated</CardTitle>
            <CardDescription>
              What each letter says is fixed at the moment it is generated. An
              issued letter cannot be edited — it is voided, with a reason, and
              a corrected one is generated afresh.
            </CardDescription>
          </CardHeader>
          <CardContent>
            {letterRows.length === 0 ? (
              <EmptyState
                title="No letters generated"
                description="Nothing has been generated in this company yet."
              />
            ) : (
              <div className="overflow-x-auto rounded-lg border">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Employee</TableHead>
                      <TableHead>Template</TableHead>
                      <TableHead>Status</TableHead>
                      <TableHead>Generated</TableHead>
                      <TableHead>Issued</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {letterRows.map((letter) => {
                      const status = letterStatusStyle(letter.status);
                      const version = versionById.get(letter.template_version_id);
                      const template = version
                        ? templateById.get(version.template_id)
                        : undefined;
                      const person = personById.get(letter.employee_id);
                      return (
                        <TableRow key={letter.id}>
                          <TableCell className="font-medium">
                            <Link
                              href={`/letters/${letter.id}`}
                              className="underline underline-offset-4"
                            >
                              {person
                                ? employeeDisplayName(person)
                                : "Not visible to you"}
                            </Link>
                            {letter.purpose ? (
                              <span className="block text-xs font-normal text-muted-foreground">
                                {letter.purpose}
                              </span>
                            ) : null}
                          </TableCell>
                          <TableCell>
                            {template
                              ? `${template.code} — ${template.name}`
                              : "Template not visible"}
                            {version ? (
                              <span className="block text-xs text-muted-foreground">
                                version {version.version_number}
                              </span>
                            ) : null}
                          </TableCell>
                          <TableCell>
                            <Badge
                              variant={status.variant}
                              className={status.className}
                            >
                              {status.label}
                            </Badge>
                          </TableCell>
                          <TableCell className="whitespace-nowrap">
                            {formatDateTime(letter.created_at)}
                          </TableCell>
                          <TableCell className="whitespace-nowrap">
                            {letter.issued_at
                              ? formatDateTime(letter.issued_at)
                              : "—"}
                          </TableCell>
                        </TableRow>
                      );
                    })}
                  </TableBody>
                </Table>
              </div>
            )}
          </CardContent>
        </Card>

        {canConfigure ? (
          <Card>
            <CardHeader>
              <CardTitle>Configuring templates</CardTitle>
              <CardDescription>
                A template version declares the merge fields it may use. A
                placeholder for a field it has not declared is not substituted —
                it is left visible in the letter, so a template reaching for
                something it may not use is obviously wrong rather than quietly
                producing an empty sentence.
              </CardDescription>
            </CardHeader>
            <CardContent>
              <div className="flex flex-wrap gap-2">
                {templateRows.map((template) => (
                  <Button key={template.id} asChild variant="outline" size="sm">
                    <Link href={`/letters/templates/${template.id}`}>
                      {template.code}
                    </Link>
                  </Button>
                ))}
              </div>
            </CardContent>
          </Card>
        ) : null}
      </div>
    </div>
  );
}
