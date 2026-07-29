import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { AlertTriangle, EyeOff, ShieldCheck } from "lucide-react";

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
import { EmptyState, PageHeader } from "@/components/shell/page-header";
import {
  DECLARED_ATTRIBUTE_LABELS,
  formatDate,
  formatScore,
  groupOptionsFor,
  questionTypeLabel,
  resolveGroupBy,
  surveyStatusStyle,
  titleise,
  type SurveyResultRow,
} from "@/domains/engagement/format";
import { AddQuestionDialog, SurveyStatusButtons } from "../../engagement-dialogs";

export const metadata: Metadata = { title: "Survey" };

const UUID_PATTERN =
  /^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$/;

/**
 * One question's figures inside one group.
 *
 * When the database says a group is suppressed, this renders the note it gave
 * and nothing else — not the average, and not the response count. "3
 * responses, withheld" in a team of four says who did not answer, which is the
 * whole thing the suppression exists to stop. The count that arrives on a
 * suppressed row is zero for exactly that reason; it is not shown either.
 */
function ResultRow({
  row,
  mayIdentify,
}: {
  row: SurveyResultRow;
  mayIdentify: boolean;
}) {
  return (
    <li className="px-3 py-3">
      <p className="text-sm font-medium">{row.question}</p>
      <div className="mt-0.5 flex flex-wrap items-center gap-1.5">
        <Badge variant="outline">{questionTypeLabel(row.question_type)}</Badge>
        {mayIdentify ? (
          <Badge
            variant="secondary"
            className="bg-amber-100 text-amber-900 dark:bg-amber-950 dark:text-amber-200"
          >
            <AlertTriangle className="size-3" aria-hidden />
            Answers here can identify who wrote them
          </Badge>
        ) : null}
      </div>

      {row.is_suppressed ? (
        <p
          role="note"
          className="mt-2 rounded-md border border-dashed bg-muted/50 px-3 py-2 text-sm text-muted-foreground"
        >
          {row.note ??
            "Withheld: too few responses in this group to report without identifying somebody."}
        </p>
      ) : (
        <dl className="mt-2 flex flex-wrap gap-6">
          <div>
            <dt className="text-xs uppercase text-muted-foreground">Responses</dt>
            <dd className="text-lg font-semibold tabular-nums">
              {row.response_count ?? "—"}
            </dd>
          </div>
          <div>
            <dt className="text-xs uppercase text-muted-foreground">Average</dt>
            <dd className="text-lg font-semibold tabular-nums">
              {row.average_score === null || row.average_score === undefined ? (
                <span className="text-sm font-normal text-muted-foreground">
                  No average — answers here are not numbers
                </span>
              ) : (
                formatScore(row.average_score)
              )}
            </dd>
          </div>
        </dl>
      )}
    </li>
  );
}

export default async function SurveyPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ group?: string }>;
}) {
  const { id } = await params;
  const { group } = await searchParams;
  await requirePermission(PERMISSIONS.ENGAGEMENT_MANAGE);
  if (!UUID_PATTERN.test(id)) notFound();

  const supabase = await getServerSupabase();
  const { data: survey } = await supabase
    .from("surveys")
    .select("*")
    .eq("id", id)
    .maybeSingle();
  if (!survey) notFound();

  // Only splits the survey declared. `survey_results` raises for anything
  // else, because that attribute was never captured on a response; offering it
  // would be offering an answer the database will refuse to give.
  const groupOptions = groupOptionsFor(survey);
  const groupBy = resolveGroupBy(group, groupOptions);

  const [{ data: questions }, { data: results, error: resultsError }] =
    await Promise.all([
      supabase
        .from("survey_questions")
        .select("*")
        .eq("survey_id", survey.id)
        .order("question_order"),
      supabase.rpc("survey_results", { p_survey: survey.id, p_group_by: groupBy }),
    ]);

  const questionRows = questions ?? [];
  // Every figure below is the database's. Nothing here counts, averages, or
  // re-derives anything, and a suppressed row is rendered as the note alone.
  const resultRows: SurveyResultRow[] = results ?? [];

  const mayIdentifyByQuestion = new Map(
    questionRows.map((question) => [question.question, question.may_identify_respondent]),
  );

  const groups: Array<{ label: string; rows: SurveyResultRow[] }> = [];
  for (const row of resultRows) {
    const existing = groups.find((entry) => entry.label === row.group_label);
    if (existing) existing.rows.push(row);
    else groups.push({ label: row.group_label, rows: [row] });
  }
  const suppressedGroups = groups.filter((entry) =>
    entry.rows.every((row) => row.is_suppressed),
  ).length;

  const status = surveyStatusStyle(survey.status);
  const declared = DECLARED_ATTRIBUTE_LABELS.filter((attribute) => survey[attribute.key]);

  return (
    <div>
      <PageHeader title={survey.title} description={survey.description ?? undefined}>
        <SurveyStatusButtons surveyId={survey.id} status={survey.status} />
        <Button asChild variant="ghost">
          <Link href="/engagement">← Engagement</Link>
        </Button>
      </PageHeader>

      <div className="mb-4 flex flex-wrap items-center gap-2">
        <Badge variant={status.variant} className={status.className}>
          {status.label}
        </Badge>
        <Badge variant="outline">{survey.code}</Badge>
        <Badge variant="outline">{titleise(survey.survey_type)}</Badge>
        {survey.is_anonymous ? (
          <Badge variant="secondary">
            <EyeOff className="size-3" aria-hidden />
            Anonymous
          </Badge>
        ) : (
          <Badge variant="outline">Responses are named</Badge>
        )}
        <Badge variant="outline">
          <ShieldCheck className="size-3" aria-hidden />
          Withheld below {survey.minimum_responses_to_report}
        </Badge>
        <span className="text-sm text-muted-foreground">
          {survey.opens_on ? `Opens ${formatDate(survey.opens_on)}` : "No opening date"}
          {survey.closes_on ? ` · closes ${formatDate(survey.closes_on)}` : ""}
        </span>
      </div>

      <div className="grid gap-6">
        {/* (a) What it collects */}
        <Card>
          <CardHeader>
            <CardTitle>What this survey collects</CardTitle>
            <CardDescription>
              {survey.is_anonymous
                ? "Responses carry no link to the person who gave them. The database refuses to record one, so this cannot be undone by an import or a correction."
                : "Responses record who gave them, because that is what this survey said it would do."}
            </CardDescription>
          </CardHeader>
          <CardContent>
            <div className="grid gap-3">
              <div>
                <p className="text-xs uppercase text-muted-foreground">
                  Attributes captured on a response
                </p>
                <div className="mt-1 flex flex-wrap gap-1.5">
                  {declared.length === 0 ? (
                    <span className="text-sm text-muted-foreground">
                      None. Results are one figure for everybody, and cannot be
                      split by anything.
                    </span>
                  ) : (
                    declared.map((attribute) => (
                      <Badge key={attribute.key} variant="outline">
                        {attribute.label}
                      </Badge>
                    ))
                  )}
                </div>
                <p className="mt-1 text-xs text-muted-foreground">
                  Anything not listed is discarded by the database at response
                  time, so results can never be narrowed by it afterwards.
                </p>
              </div>
              {survey.purpose ? (
                <div>
                  <p className="text-xs uppercase text-muted-foreground">Purpose</p>
                  <p className="text-sm">{survey.purpose}</p>
                </div>
              ) : null}
            </div>
          </CardContent>
        </Card>

        {/* (b) Results */}
        <Card>
          <CardHeader>
            <CardTitle>Results</CardTitle>
            <CardDescription>
              Computed by <code>survey_results</code>, which applies this
              survey&apos;s own minimum of{" "}
              {survey.minimum_responses_to_report} before it returns anything.
              A group below that comes back with no figures at all — no average
              and no count — because a withheld count is itself a disclosure.
            </CardDescription>
          </CardHeader>
          <CardContent>
            {groupOptions.length > 1 ? (
              <nav className="mb-4 flex flex-wrap gap-2" aria-label="Split results by">
                {groupOptions.map((option) => (
                  <Button
                    key={option.value}
                    asChild
                    size="sm"
                    variant={option.value === groupBy ? "default" : "outline"}
                  >
                    <Link
                      href={
                        option.value === "none"
                          ? `/engagement/surveys/${survey.id}`
                          : `/engagement/surveys/${survey.id}?group=${option.value}`
                      }
                    >
                      {option.label}
                    </Link>
                  </Button>
                ))}
              </nav>
            ) : (
              <p className="mb-4 text-sm text-muted-foreground">
                This survey declared no attribute to split by, so there is one
                set of figures for everybody.
              </p>
            )}

            {resultsError ? (
              <div role="note" className="rounded-lg border bg-muted/40 px-4 py-3 text-sm">
                The results could not be read
                {resultsError.message ? `: ${resultsError.message}` : "."}
              </div>
            ) : groups.length === 0 ? (
              <EmptyState
                title="Nothing to report yet"
                description="No answer has been recorded against this survey."
              />
            ) : (
              <div className="grid gap-4">
                {suppressedGroups > 0 ? (
                  <p
                    role="note"
                    className="rounded-md border border-dashed bg-muted/50 px-3 py-2 text-sm text-muted-foreground"
                  >
                    {suppressedGroups === 1
                      ? "One group is withheld entirely."
                      : `${suppressedGroups} groups are withheld entirely.`}{" "}
                    Nothing is shown for a withheld group, not even how many
                    people are in it.
                  </p>
                ) : null}

                {groups.map((entry) => (
                  <section key={entry.label} className="rounded-lg border">
                    <h3 className="border-b bg-muted/40 px-3 py-2 text-sm font-medium">
                      {entry.label}
                    </h3>
                    <ul className="divide-y">
                      {entry.rows.map((row) => (
                        <ResultRow
                          key={`${entry.label}-${row.question}`}
                          row={row}
                          mayIdentify={mayIdentifyByQuestion.get(row.question) ?? false}
                        />
                      ))}
                    </ul>
                  </section>
                ))}
              </div>
            )}
          </CardContent>
        </Card>

        {/* (c) Questions */}
        <Card>
          <CardHeader>
            <CardTitle>Questions</CardTitle>
            <CardDescription>
              What people are asked, in the order they are asked it. Questions
              can only be changed while the survey is a draft.
            </CardDescription>
            {survey.status === "draft" ? (
              <div className="mt-2">
                <AddQuestionDialog surveyId={survey.id} />
              </div>
            ) : null}
          </CardHeader>
          <CardContent>
            {questionRows.length === 0 ? (
              <EmptyState
                title="No questions yet"
                description="A survey cannot be opened until it asks something."
              />
            ) : (
              <ol className="divide-y rounded-lg border">
                {questionRows.map((question) => (
                  <li key={question.id} className="px-3 py-2.5">
                    <p className="text-sm">
                      <span className="mr-2 font-mono text-xs text-muted-foreground">
                        {question.question_order}
                      </span>
                      {question.question}
                    </p>
                    <div className="mt-1 flex flex-wrap items-center gap-1.5">
                      <Badge variant="outline">
                        {questionTypeLabel(question.question_type)}
                      </Badge>
                      {question.question_type === "scale" &&
                      question.scale_min !== null &&
                      question.scale_max !== null ? (
                        <Badge variant="outline">
                          {question.scale_min} ({question.scale_min_label ?? "low"}) to{" "}
                          {question.scale_max} ({question.scale_max_label ?? "high"})
                        </Badge>
                      ) : null}
                      {question.is_required ? (
                        <Badge variant="outline">Required</Badge>
                      ) : (
                        <Badge variant="secondary">Optional</Badge>
                      )}
                      {question.may_identify_respondent ? (
                        <Badge
                          variant="secondary"
                          className="bg-amber-100 text-amber-900 dark:bg-amber-950 dark:text-amber-200"
                        >
                          <AlertTriangle className="size-3" aria-hidden />
                          Can identify whoever wrote it
                        </Badge>
                      ) : null}
                    </div>
                  </li>
                ))}
              </ol>
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
