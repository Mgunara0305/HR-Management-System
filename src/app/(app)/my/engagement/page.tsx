import type { Metadata } from "next";
import Link from "next/link";
import { EyeOff, Sparkles } from "lucide-react";

import { getAccessContext } from "@/lib/permissions";
import { getActiveCompany } from "@/lib/company-context";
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
  formatDate,
  suggestionStatusStyle,
  titleise,
} from "@/domains/engagement/format";
import {
  SuggestionBox,
  SurveyResponseForm,
  type SurveyQuestionView,
  type SurveyView,
} from "./engagement-forms";

export const metadata: Metadata = { title: "Surveys & ideas" };

const DESCRIPTION =
  "Surveys that are open to you, and a box for the things you think should change.";

/** `choices` is jsonb; take the strings out of it and ignore anything else. */
function choiceList(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  return value.filter((entry): entry is string => typeof entry === "string");
}

export default async function MyEngagementPage() {
  // No permission gate: responding is something everybody can do, and the
  // permission that governs it is checked by the action itself.
  const ctx = await getAccessContext();
  const activeCompany = await getActiveCompany(ctx);

  const supabase = await getServerSupabase();
  const { data: employeeId } = await supabase.rpc("current_employee_id");
  const { data: employee } = employeeId
    ? await supabase
        .from("employees")
        .select("id, company_id")
        .eq("id", employeeId)
        .maybeSingle()
    : { data: null };

  const companyId = employee?.company_id ?? activeCompany?.id ?? null;

  if (!companyId) {
    return (
      <div>
        <PageHeader title="Surveys & ideas" description={DESCRIPTION} />
        <EmptyState
          title="No company selected"
          description="Your account has no company visibility yet. Contact your administrator."
        />
      </div>
    );
  }

  const today = new Date().toISOString().slice(0, 10);

  const [{ data: surveys }, { data: mySuggestions }] = await Promise.all([
    supabase
      .from("surveys")
      .select("*")
      .eq("company_id", companyId)
      .eq("status", "open")
      .order("closes_on", { ascending: true, nullsFirst: false })
      .limit(25),
    employeeId
      ? supabase
          .from("suggestions")
          .select("*")
          .eq("submitted_by_employee_id", employeeId)
          .order("submitted_on", { ascending: false })
          .limit(50)
      : Promise.resolve({ data: [] }),
  ]);

  const surveyRows = (surveys ?? []).filter(
    (survey) => survey.closes_on === null || survey.closes_on >= today,
  );

  const { data: questions } =
    surveyRows.length > 0
      ? await supabase
          .from("survey_questions")
          .select("*")
          .in(
            "survey_id",
            surveyRows.map((survey) => survey.id),
          )
          .order("question_order")
      : { data: [] };

  const questionsBySurvey = new Map<string, SurveyQuestionView[]>();
  for (const question of questions ?? []) {
    const view: SurveyQuestionView = {
      id: question.id,
      order: question.question_order,
      question: question.question,
      questionType: question.question_type,
      scaleMin: question.scale_min,
      scaleMax: question.scale_max,
      scaleMinLabel: question.scale_min_label,
      scaleMaxLabel: question.scale_max_label,
      choices: choiceList(question.choices),
      isRequired: question.is_required,
      mayIdentifyRespondent: question.may_identify_respondent,
    };
    const existing = questionsBySurvey.get(question.survey_id);
    if (existing) existing.push(view);
    else questionsBySurvey.set(question.survey_id, [view]);
  }

  const surveyViews: SurveyView[] = surveyRows
    .map((survey) => ({
      id: survey.id,
      title: survey.title,
      description: survey.description,
      isAnonymous: survey.is_anonymous,
      closesOn: survey.closes_on,
      questions: questionsBySurvey.get(survey.id) ?? [],
    }))
    .filter((survey) => survey.questions.length > 0);

  const suggestionRows = mySuggestions ?? [];

  return (
    <div>
      <PageHeader title="Surveys & ideas" description={DESCRIPTION}>
        <Button asChild variant="outline" size="sm">
          <Link href="/engagement/recognition">
            <Sparkles className="size-4" aria-hidden />
            Recognition wall
          </Link>
        </Button>
      </PageHeader>

      <div className="grid gap-6">
        {/* (a) Open surveys */}
        {surveyViews.length === 0 ? (
          <Card>
            <CardHeader>
              <CardTitle>Surveys</CardTitle>
              <CardDescription>
                Surveys open to you appear here while they are running.
              </CardDescription>
            </CardHeader>
            <CardContent>
              <EmptyState
                title="No survey is open"
                description="Nothing is being asked of you at the moment."
              />
            </CardContent>
          </Card>
        ) : (
          surveyViews.map((survey) => (
            <Card key={survey.id}>
              <CardHeader>
                <CardTitle className="flex flex-wrap items-center gap-2">
                  {survey.title}
                  {survey.isAnonymous ? (
                    <Badge
                      variant="secondary"
                      className="bg-emerald-100 text-emerald-900 dark:bg-emerald-950 dark:text-emerald-200"
                    >
                      <EyeOff className="size-3" aria-hidden />
                      Anonymous
                    </Badge>
                  ) : (
                    <Badge variant="outline">Records who answered</Badge>
                  )}
                </CardTitle>
                <CardDescription>
                  {survey.description ?? "A short survey."}
                  {survey.closesOn ? ` Closes ${formatDate(survey.closesOn)}.` : ""}
                </CardDescription>
              </CardHeader>
              <CardContent>
                <SurveyResponseForm survey={survey} />
                <p className="mt-4 text-xs text-muted-foreground">
                  Nothing here records whether you have already answered an
                  anonymous survey — that record would be the link the anonymity
                  exists to avoid. If you are not sure, ask HR whether the count
                  looks right rather than answering twice.
                </p>
              </CardContent>
            </Card>
          ))
        )}

        {/* (b) Suggestion box */}
        <Card>
          <CardHeader>
            <CardTitle>Suggestion box</CardTitle>
            <CardDescription>
              Something that would work better, cost less, or be safer. Send it
              in your own name and somebody can come back to you; send it
              anonymously and nothing about who sent it is stored at all.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <SuggestionBox
              companyId={companyId}
              hasEmployeeRecord={Boolean(employeeId)}
            />
          </CardContent>
        </Card>

        {/* (c) What came of your own suggestions */}
        <Card>
          <CardHeader>
            <CardTitle>Your suggestions</CardTitle>
            <CardDescription>
              Ideas you sent in your own name, and what was decided about each.
              Anything you sent anonymously is not listed — nothing links it to
              you, which is the point.
            </CardDescription>
          </CardHeader>
          <CardContent>
            {suggestionRows.length === 0 ? (
              <p className="text-sm text-muted-foreground">
                You have not sent a suggestion in your own name.
              </p>
            ) : (
              <ul className="divide-y rounded-lg border">
                {suggestionRows.map((suggestion) => {
                  const status = suggestionStatusStyle(suggestion.status);
                  return (
                    <li key={suggestion.id} className="px-3 py-3">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-sm font-medium">{suggestion.title}</span>
                        <Badge variant={status.variant} className={status.className}>
                          {status.label}
                        </Badge>
                        {suggestion.category ? (
                          <Badge variant="outline">
                            {titleise(suggestion.category)}
                          </Badge>
                        ) : null}
                        <span className="text-xs text-muted-foreground">
                          {formatDate(suggestion.submitted_on)}
                        </span>
                      </div>
                      <p className="mt-1 text-sm text-muted-foreground">
                        {suggestion.detail}
                      </p>
                      {suggestion.response ? (
                        <p className="mt-2 rounded-md border bg-muted/40 px-3 py-2 text-sm">
                          {suggestion.response}
                          {suggestion.implemented_on
                            ? ` (done ${formatDate(suggestion.implemented_on)})`
                            : ""}
                        </p>
                      ) : (
                        <p className="mt-1 text-xs text-muted-foreground">
                          No decision has been recorded yet.
                        </p>
                      )}
                    </li>
                  );
                })}
              </ul>
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
