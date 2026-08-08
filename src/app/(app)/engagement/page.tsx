import type { Metadata } from "next";
import Link from "next/link";
import { EyeOff, Sparkles } from "lucide-react";

import { requirePermission } from "@/lib/permissions";
import { PERMISSIONS } from "@/lib/permissions/keys";
import { getActiveCompany } from "@/lib/company-context";
import { getServerSupabase } from "@/lib/database/server";
import { employeeDisplayName } from "@/domains/employees/queries";
import { Badge } from "@/components/ui/badge";
import { StatusBadge } from "@/components/ui/status-badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardAction,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { DataTable } from "@/components/data/data-table";
import { EmptyState, PageHeader } from "@/components/shell/page-header";
import {
  DECLARED_ATTRIBUTE_LABELS,
  SUGGESTION_OPEN_STATUSES,
  formatAward,
  formatDate,
  plural,
  recognitionStatusStyle,
  suggestionStatusStyle,
  surveyStatusStyle,
  titleise,
} from "@/domains/engagement/format";
import {
  CreateSurveyDialog,
  RecognitionTypeDialog,
  ReviewSuggestionDialog,
  type RecognitionTypeOption,
} from "./engagement-dialogs";

export const metadata: Metadata = { title: "Engagement" };

const DESCRIPTION =
  "Surveys and what came back, ideas people have put forward and what was decided about them, and who has been recognised.";

function SectionCard({
  title,
  description,
  action,
  children,
}: {
  title: string;
  description: string;
  action?: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <Card>
      <CardHeader>
        <CardTitle>{title}</CardTitle>
        <CardDescription>{description}</CardDescription>
        {action ? <CardAction>{action}</CardAction> : null}
      </CardHeader>
      <CardContent>{children}</CardContent>
    </Card>
  );
}

/** A name we may show, or an honest statement that we may not. */
function RestrictedName({ name }: { name: string | null }) {
  if (name) return <>{name}</>;
  return <span className="text-muted-foreground italic">Not visible to your account</span>;
}

export default async function EngagementPage() {
  const ctx = await requirePermission(PERMISSIONS.ENGAGEMENT_MANAGE);
  const activeCompany = await getActiveCompany(ctx);

  if (!activeCompany) {
    return (
      <div>
        <PageHeader title="Engagement" description={DESCRIPTION} />
        <EmptyState
          title="No company selected"
          description="Your account has no company visibility yet. Contact your administrator."
        />
      </div>
    );
  }

  const supabase = await getServerSupabase();

  const [{ data: surveys }, { data: suggestions }, { data: recognitions }, { data: types }] =
    await Promise.all([
      supabase
        .from("surveys")
        .select("*")
        .eq("company_id", activeCompany.id)
        .order("created_at", { ascending: false })
        .limit(100),
      supabase
        .from("suggestions")
        .select("*")
        .eq("company_id", activeCompany.id)
        .order("submitted_on", { ascending: false })
        .limit(200),
      supabase
        .from("recognitions")
        .select("*")
        .eq("company_id", activeCompany.id)
        .order("awarded_on", { ascending: false })
        .limit(25),
      supabase
        .from("recognition_types")
        .select("*")
        .eq("company_id", activeCompany.id)
        .order("code"),
    ]);

  const surveyRows = surveys ?? [];
  const suggestionRows = suggestions ?? [];
  const recognitionRows = recognitions ?? [];
  const typeRows = types ?? [];

  // How many responses each survey has, counted by the database. This is a
  // total, not a result: every figure broken down by anything comes from
  // `survey_results`, which withholds any group below the survey's own
  // minimum. Nothing on this page splits a total.
  const responseCounts = new Map(
    await Promise.all(
      surveyRows.map(async (survey) => {
        const { count } = await supabase
          .from("survey_responses")
          .select("id", { count: "exact", head: true })
          .eq("survey_id", survey.id);
        return [survey.id, count ?? 0] as [string, number];
      }),
    ),
  );

  // The badge style, the response count and the declared-attribute filter
  // resolved once per survey. The split list in particular walked the whole
  // attribute catalogue inside the cell.
  const surveyTableRows = surveyRows.map((survey) => ({
    survey,
    status: surveyStatusStyle(survey.status),
    responses: responseCounts.get(survey.id) ?? 0,
    splits: DECLARED_ATTRIBUTE_LABELS.filter(
      (attribute) => survey[attribute.key],
    ),
  }));

  const employeeIds = [
    ...new Set(
      [
        ...recognitionRows.map((recognition) => recognition.employee_id),
        ...recognitionRows
          .map((recognition) => recognition.nominated_by_employee_id)
          .filter((value): value is string => value !== null),
        ...suggestionRows
          .map((suggestion) => suggestion.submitted_by_employee_id)
          .filter((value): value is string => value !== null),
      ].filter(Boolean),
    ),
  ];
  const { data: employees } =
    employeeIds.length > 0
      ? await supabase
          .from("employees")
          .select("id, first_name, surname, preferred_name")
          .in("id", employeeIds)
      : { data: [] };
  const employeeNameById = new Map(
    (employees ?? []).map((employee) => [employee.id, employeeDisplayName(employee)]),
  );

  const typeNameById = new Map(typeRows.map((type) => [type.id, type.name]));
  const typeOptions: RecognitionTypeOption[] = typeRows.map((type) => ({
    id: type.id,
    code: type.code,
    name: type.name,
    description: type.description,
    hasMonetaryValue: type.has_monetary_value,
    defaultAmount: type.default_amount,
    currencyCode: type.currency_code,
    requiresApproval: type.requires_approval,
    isArchived: type.is_archived,
  }));

  const awaitingReview = suggestionRows.filter((suggestion) =>
    (SUGGESTION_OPEN_STATUSES as readonly string[]).includes(suggestion.status),
  );
  const decided = suggestionRows.filter(
    (suggestion) => !awaitingReview.includes(suggestion),
  );

  return (
    <div>
      <PageHeader
        title="Engagement"
        description={`${DESCRIPTION} ${activeCompany.name}.`}
      >
        <CreateSurveyDialog companyId={activeCompany.id} />
        <Button asChild variant="outline" size="sm">
          <Link href="/engagement/recognition">
            <Sparkles className="size-4" aria-hidden />
            Recognition wall
          </Link>
        </Button>
      </PageHeader>

      <p className="mb-6 rounded-md border bg-muted/40 px-3 py-2 text-sm text-muted-foreground">
        An anonymous survey stores no link between a response and the person who
        gave it, and results for any group below the survey&apos;s own minimum
        are withheld by the database rather than by whoever writes the report.
        The totals below are counts of responses, not results.
      </p>

      <div className="grid gap-6">
        {/* (a) Surveys */}
        <SectionCard
          title="Surveys"
          description="What each survey collects, how many responses it has, and the smallest group it will report on."
        >
          <DataTable
            columns={[
              {
                key: "code",
                header: "Code",
                cell: (r) => (
                  <Link
                    href={`/engagement/surveys/${r.survey.id}`}
                    className="font-mono text-xs underline-offset-4 hover:underline"
                  >
                    {r.survey.code}
                  </Link>
                ),
              },
              {
                key: "title",
                header: "Title",
                hideLabelInCard: true,
                cell: (r) => (
                  <div className="max-w-sm">
                    <span className="font-medium">{r.survey.title}</span>
                    <span className="block truncate text-xs text-muted-foreground">
                      {titleise(r.survey.survey_type)}
                    </span>
                  </div>
                ),
              },
              {
                key: "responses",
                header: "Responses",
                cell: (r) => <span className="tabular-nums">{r.responses}</span>,
              },
              {
                // Anonymity is how the survey was set up, not a status, so it
                // stays a plain badge — and the withholding threshold sits
                // under it, because the two are the same promise.
                key: "anonymity",
                header: "Anonymity",
                cell: (r) => (
                  <>
                    {r.survey.is_anonymous ? (
                      <Badge variant="secondary">
                        <EyeOff className="size-3" aria-hidden />
                        Anonymous
                      </Badge>
                    ) : (
                      <Badge variant="outline">Named</Badge>
                    )}
                    <span className="mt-1 block text-xs text-muted-foreground">
                      withheld below {r.survey.minimum_responses_to_report}
                    </span>
                  </>
                ),
              },
              {
                key: "splits",
                header: "Reports split by",
                hideOnMobile: true,
                cell: (r) => (
                  <div className="max-w-[12rem]">
                    {r.splits.length === 0 ? (
                      <span className="text-xs text-muted-foreground">
                        Nothing — one figure for everybody
                      </span>
                    ) : (
                      <span className="text-xs">
                        {r.splits.map((split) => split.label).join(", ")}
                      </span>
                    )}
                  </div>
                ),
              },
              {
                key: "open",
                header: "Open",
                hideOnMobile: true,
                cell: (r) => (
                  <span className="whitespace-nowrap text-xs text-muted-foreground">
                    {r.survey.opens_on ? formatDate(r.survey.opens_on) : "—"}
                    {r.survey.closes_on
                      ? ` to ${formatDate(r.survey.closes_on)}`
                      : ""}
                  </span>
                ),
              },
              {
                key: "status",
                header: "Status",
                cell: (r) => <StatusBadge {...r.status} />,
              },
              {
                key: "results",
                header: "Results",
                align: "right",
                hideLabelInCard: true,
                cell: (r) => (
                  <Button asChild variant="outline" size="xs">
                    <Link href={`/engagement/surveys/${r.survey.id}`}>Open</Link>
                  </Button>
                ),
              },
            ]}
            rows={surveyTableRows}
            rowKey={(r) => r.survey.id}
            params={{
              page: 1,
              pageSize: Math.max(surveyTableRows.length, 1),
              query: "",
              sort: null,
              direction: "asc",
            }}
            searchParams={undefined}
            pathname="/engagement"
            paramPrefix="sv"
            total={surveyTableRows.length}
            caption="Engagement surveys"
            emptyTitle="No survey yet"
            emptyDescription="Nothing has been asked of anybody at this company."
          />
        </SectionCard>

        {/* (b) Suggestions awaiting review */}
        <SectionCard
          title="Suggestions awaiting review"
          description="Ideas nobody has decided about yet. A suggestion scheme dies of silence, not of refusals — a decline with a reason is a decision; no answer is not."
        >
          {awaitingReview.length === 0 ? (
            <EmptyState
              title="Nothing waiting"
              description={
                decided.length > 0
                  ? `${plural(decided.length, "suggestion")} have been decided.`
                  : "Nobody has suggested anything yet."
              }
            />
          ) : (
            <ul className="divide-y rounded-lg border">
              {awaitingReview.map((suggestion) => {
                const status = suggestionStatusStyle(suggestion.status);
                return (
                  <li
                    key={suggestion.id}
                    className="flex flex-wrap items-start justify-between gap-3 px-3 py-3"
                  >
                    <div className="min-w-0">
                      <p className="text-sm font-medium">
                        <span className="font-mono text-xs text-muted-foreground">
                          {suggestion.reference ?? "No reference"}
                        </span>{" "}
                        {suggestion.title}
                      </p>
                      <p className="mt-0.5 text-sm text-muted-foreground">
                        {suggestion.detail}
                      </p>
                      <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
                        <StatusBadge {...status} />
                        {suggestion.is_anonymous ? (
                          <Badge variant="secondary">
                            <EyeOff className="size-3" aria-hidden />
                            Anonymous — nobody to reply to
                          </Badge>
                        ) : (
                          <Badge variant="outline">
                            <RestrictedName
                              name={
                                suggestion.submitted_by_employee_id
                                  ? (employeeNameById.get(
                                      suggestion.submitted_by_employee_id,
                                    ) ?? null)
                                  : null
                              }
                            />
                          </Badge>
                        )}
                        {suggestion.category ? (
                          <Badge variant="outline">{titleise(suggestion.category)}</Badge>
                        ) : null}
                        <span className="text-xs text-muted-foreground">
                          {formatDate(suggestion.submitted_on)}
                        </span>
                      </div>
                    </div>
                    <ReviewSuggestionDialog
                      suggestion={{
                        id: suggestion.id,
                        reference: suggestion.reference,
                        title: suggestion.title,
                        status: suggestion.status,
                        isAnonymous: suggestion.is_anonymous,
                      }}
                    />
                  </li>
                );
              })}
            </ul>
          )}
        </SectionCard>

        {/* (c) Decided suggestions */}
        {decided.length > 0 ? (
          <SectionCard
            title="Suggestions already decided"
            description="What was decided, and the reason given. Whoever made a suggestion in their own name can read this."
          >
            <ul className="divide-y rounded-lg border">
              {decided.slice(0, 25).map((suggestion) => {
                const status = suggestionStatusStyle(suggestion.status);
                return (
                  <li key={suggestion.id} className="px-3 py-3">
                    <div className="flex flex-wrap items-center gap-2">
                      <StatusBadge {...status} />
                      <span className="text-sm font-medium">{suggestion.title}</span>
                      <span className="text-xs text-muted-foreground">
                        {suggestion.decided_at
                          ? formatDate(suggestion.decided_at)
                          : formatDate(suggestion.submitted_on)}
                      </span>
                    </div>
                    {suggestion.response ? (
                      <p className="mt-1 text-sm text-muted-foreground">
                        {suggestion.response}
                      </p>
                    ) : null}
                  </li>
                );
              })}
            </ul>
          </SectionCard>
        ) : null}

        {/* (d) Recent recognition */}
        <SectionCard
          title="Recent recognition"
          description="The last twenty-five, whether or not they are on the public wall."
          action={
            <Button asChild variant="outline" size="xs">
              <Link href="/engagement/recognition">The wall</Link>
            </Button>
          }
        >
          {recognitionRows.length === 0 ? (
            <EmptyState
              title="Nothing recorded"
              description="Nobody has been recognised at this company yet."
            />
          ) : (
            <ul className="divide-y rounded-lg border">
              {recognitionRows.map((recognition) => {
                const status = recognitionStatusStyle(recognition.status);
                const award = formatAward(
                  recognition.monetary_amount,
                  recognition.currency_code,
                );
                return (
                  <li key={recognition.id} className="px-3 py-3">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-sm font-medium">
                        <RestrictedName
                          name={employeeNameById.get(recognition.employee_id) ?? null}
                        />
                      </span>
                      <Badge variant="outline">
                        {typeNameById.get(recognition.recognition_type_id) ?? "Award"}
                      </Badge>
                      <StatusBadge {...status} />
                      {award ? <Badge variant="outline">{award}</Badge> : null}
                      {!recognition.is_public ? (
                        <Badge variant="secondary">
                          <EyeOff className="size-3" aria-hidden />
                          Not on the wall
                        </Badge>
                      ) : null}
                      <span className="text-xs text-muted-foreground">
                        {formatDate(recognition.awarded_on)}
                      </span>
                    </div>
                    <p className="mt-1 text-sm text-muted-foreground">
                      {recognition.reason}
                    </p>
                    {recognition.nominated_by_employee_id ? (
                      <p className="mt-1 text-xs text-muted-foreground">
                        Nominated by{" "}
                        <RestrictedName
                          name={
                            employeeNameById.get(
                              recognition.nominated_by_employee_id,
                            ) ?? null
                          }
                        />
                      </p>
                    ) : null}
                  </li>
                );
              })}
            </ul>
          )}
        </SectionCard>

        {/* (e) Configuration */}
        <SectionCard
          title="Kinds of recognition"
          description="What an organisation recognises, and whether an award carries money, are its decisions. They are configuration, and the database enforces the approval rule recorded here."
          action={<RecognitionTypeDialog companyId={activeCompany.id} />}
        >
          {typeOptions.length === 0 ? (
            <p className="text-sm text-muted-foreground">
              No kind of recognition is configured, so none can be given.
            </p>
          ) : (
            <ul className="divide-y rounded-lg border">
              {typeOptions.map((type) => (
                <li
                  key={type.id}
                  className="flex flex-wrap items-start justify-between gap-3 px-3 py-2.5"
                >
                  <div className="min-w-0">
                    <p className="text-sm font-medium">
                      <span className="font-mono text-xs text-muted-foreground">
                        {type.code}
                      </span>{" "}
                      {type.name}
                    </p>
                    {type.description ? (
                      <p className="text-xs text-muted-foreground">{type.description}</p>
                    ) : null}
                    <div className="mt-1 flex flex-wrap items-center gap-1.5">
                      {type.hasMonetaryValue ? (
                        <Badge variant="outline">
                          Carries a payment
                          {formatAward(type.defaultAmount, type.currencyCode)
                            ? ` · usually ${formatAward(type.defaultAmount, type.currencyCode)}`
                            : ""}
                        </Badge>
                      ) : (
                        <Badge variant="outline">No payment</Badge>
                      )}
                      {type.requiresApproval ? (
                        <Badge variant="secondary">Approval required</Badge>
                      ) : null}
                      {type.isArchived ? <Badge variant="secondary">Archived</Badge> : null}
                    </div>
                  </div>
                  <RecognitionTypeDialog companyId={activeCompany.id} type={type} />
                </li>
              ))}
            </ul>
          )}
        </SectionCard>
      </div>
    </div>
  );
}
