import { AlertTriangle, Info } from "lucide-react";

import { getServerSupabase } from "@/lib/database/server";
import { Badge } from "@/components/ui/badge";
import {
  Table,
  TableBody,
  TableCell,
  TableFooter,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { formatPercent, formatRating, formatScore, plural } from "@/domains/performance/format";

/**
 * PRF-002: "How this score was calculated".
 *
 * Every figure in this panel comes from `explain_performance_review`, which
 * decomposes the stored score into the weight each component carried, the
 * rating given, how that rating normalises against the cycle's scale, the
 * evidence behind it, and the contribution it made. The contribution column
 * adds up to the calculated score because the database derives both from the
 * same rating lines — nothing on this page recomputes either.
 */

interface ExplanationRow {
  component_type: string;
  component_name: string;
  weight: number;
  weight_share: number;
  raw_score: number;
  scale_max: number;
  normalised_percent: number;
  evidence_count: number;
  contribution: number;
  note: string | null;
}

const TYPE_LABELS: Record<string, string> = {
  goal: "Goal",
  competency: "Competency",
};

export async function ScoreExplanation({
  reviewId,
  calculatedScore,
  goalScore,
  competencyScore,
  goalWeightPercent,
  competencyWeightPercent,
  minEvidenceItems,
  audience = "reviewer",
}: {
  reviewId: string;
  calculatedScore: number | null;
  goalScore: number | null;
  competencyScore: number | null;
  goalWeightPercent: number | string;
  competencyWeightPercent: number | string;
  minEvidenceItems: number;
  /** Wording differs slightly when the reader is the person being scored. */
  audience?: "reviewer" | "employee";
}) {
  const supabase = await getServerSupabase();
  const { data, error } = await supabase.rpc("explain_performance_review", {
    p_review: reviewId,
  });
  const rows = (data ?? []) as ExplanationRow[];

  if (error) {
    return (
      <p className="text-sm text-destructive">
        The explanation could not be produced: {error.message}
      </p>
    );
  }

  if (rows.length === 0) {
    return (
      <p className="text-sm text-muted-foreground">
        {audience === "employee"
          ? "No ratings have been recorded yet, so there is nothing to explain. A score only exists once your reviewer has rated each goal and competency."
          : "No rated components yet. Record manager ratings, then calculate the score — the explanation appears as soon as there is something to explain."}
      </p>
    );
  }

  // A staleness check, not a calculation: if the components no longer add up
  // to the stored score, the ratings have moved since the score was produced
  // and the review must be scored again before anyone relies on the number.
  const contributionTotal = rows.reduce((sum, row) => sum + Number(row.contribution), 0);
  const stale =
    calculatedScore === null ||
    Math.abs(contributionTotal - Number(calculatedScore)) > 0.0005;

  const unevidenced = rows.filter((row) => row.note !== null);

  return (
    <div className="grid gap-3">
      <p className="text-sm text-muted-foreground">
        {audience === "employee"
          ? "Your score is the sum of the contributions below. Each line shows the weight the component carried, the rating your reviewer gave it on the cycle's scale, and the evidence recorded behind it."
          : "Each line shows the weight the component carried after the cycle's weighting, the rating given on the cycle's scale, and the resulting contribution. The contributions add up to the calculated score."}{" "}
        Goals carry {formatPercent(goalWeightPercent, 0)} of the total and
        competencies {formatPercent(competencyWeightPercent, 0)}.
      </p>

      {stale ? (
        <div
          role="alert"
          className="flex items-start gap-2 rounded-md border border-destructive/30 bg-destructive/10 px-3 py-2 text-sm text-destructive"
        >
          <AlertTriangle className="mt-0.5 size-4 shrink-0" aria-hidden />
          <span>
            {calculatedScore === null
              ? "These components have not been scored yet — the review has no calculated score to explain."
              : "The ratings have changed since this score was produced, so the contributions below no longer add up to it. The score must be calculated again before it is used."}
          </span>
        </div>
      ) : null}

      {unevidenced.length > 0 ? (
        <div className="flex items-start gap-2 rounded-md border border-amber-300 bg-amber-50 px-3 py-2 text-sm text-amber-900 dark:border-amber-900 dark:bg-amber-950 dark:text-amber-200">
          <Info className="mt-0.5 size-4 shrink-0" aria-hidden />
          <span>
            {plural(unevidenced.length, "component")} carry no recorded evidence.
            This cycle asks for at least{" "}
            {plural(minEvidenceItems, "evidence item")} behind a top rating, and
            the database refuses to finalise a top rating without it.
          </span>
        </div>
      ) : null}

      <div className="overflow-x-auto rounded-lg border">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead className="w-28">Type</TableHead>
              <TableHead>Component</TableHead>
              <TableHead className="text-right">Weight</TableHead>
              <TableHead className="text-right">Weight share</TableHead>
              <TableHead className="text-right">Rating</TableHead>
              <TableHead className="text-right">Normalised</TableHead>
              <TableHead className="text-right">Evidence</TableHead>
              <TableHead className="text-right">Contribution</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {rows.map((row) => (
              <TableRow key={`${row.component_type}-${row.component_name}`}>
                <TableCell>
                  <Badge variant="outline">
                    {TYPE_LABELS[row.component_type] ?? row.component_type}
                  </Badge>
                </TableCell>
                <TableCell>
                  <span className="font-medium">{row.component_name}</span>
                  {row.note ? (
                    <Badge
                      variant="secondary"
                      className="ml-2 bg-amber-100 text-amber-900 dark:bg-amber-950 dark:text-amber-200"
                    >
                      {row.note}
                    </Badge>
                  ) : null}
                </TableCell>
                <TableCell className="text-right tabular-nums">
                  {formatScore(row.weight, 2)}
                </TableCell>
                <TableCell className="text-right whitespace-nowrap tabular-nums">
                  {formatPercent(row.weight_share, 4)}
                </TableCell>
                <TableCell className="text-right whitespace-nowrap tabular-nums">
                  {formatRating(row.raw_score, row.scale_max)}
                </TableCell>
                <TableCell className="text-right whitespace-nowrap tabular-nums">
                  {formatPercent(row.normalised_percent, 2)}
                </TableCell>
                <TableCell className="text-right tabular-nums">
                  {row.evidence_count}
                </TableCell>
                <TableCell className="text-right font-medium whitespace-nowrap tabular-nums">
                  {formatScore(row.contribution)}
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
          <TableFooter>
            <TableRow>
              <TableCell colSpan={7} className="text-right font-medium">
                Calculated score — the sum of every contribution above
              </TableCell>
              <TableCell className="text-right font-semibold whitespace-nowrap tabular-nums">
                {formatScore(calculatedScore)}
              </TableCell>
            </TableRow>
          </TableFooter>
        </Table>
      </div>

      <p className="text-xs text-muted-foreground">
        Goal component {formatScore(goalScore)} · competency component{" "}
        {formatScore(competencyScore)} · both stored by the database when the
        score was calculated. Scores run from 0 to 100; the rating column shows
        the point chosen on this cycle&rsquo;s own scale.
      </p>
    </div>
  );
}

/**
 * Where a panel has adjusted a score, both figures are shown with the reason
 * for the difference. The calculated score is never replaced.
 */
export function ScoreComparison({
  calculatedScore,
  calibratedScore,
  finalScore,
  finalRatingLabel,
  adjustments,
}: {
  calculatedScore: number | null;
  calibratedScore: number | null;
  finalScore: number | null;
  finalRatingLabel: string | null;
  adjustments: {
    id: string;
    previous_score: number | null;
    adjusted_score: number;
    delta: number | null;
    reason: string;
    adjusted_at: string;
    session_name?: string | null;
    adjusted_by_name?: string | null;
  }[];
}) {
  const adjusted =
    calibratedScore !== null &&
    calculatedScore !== null &&
    Number(calibratedScore) !== Number(calculatedScore);

  return (
    <div className="grid gap-3">
      <dl className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <div className="rounded-md border p-3">
          <dt className="text-xs text-muted-foreground">
            Calculated from the ratings
          </dt>
          <dd className="mt-0.5 text-lg font-semibold tabular-nums">
            {formatScore(calculatedScore)}
          </dd>
        </div>
        <div className="rounded-md border p-3">
          <dt className="text-xs text-muted-foreground">Adjusted at calibration</dt>
          <dd className="mt-0.5 text-lg font-semibold tabular-nums">
            {formatScore(calibratedScore)}
          </dd>
        </div>
        <div className="rounded-md border p-3">
          <dt className="text-xs text-muted-foreground">Final score</dt>
          <dd className="mt-0.5 text-lg font-semibold tabular-nums">
            {formatScore(finalScore)}
          </dd>
        </div>
        <div className="rounded-md border p-3">
          <dt className="text-xs text-muted-foreground">Rating</dt>
          <dd className="mt-0.5 text-lg font-semibold">
            {finalRatingLabel ?? "Not yet finalised"}
          </dd>
        </div>
      </dl>

      {adjusted ? (
        <div className="rounded-md border border-violet-300 bg-violet-50 px-3 py-2 text-sm text-violet-900 dark:border-violet-900 dark:bg-violet-950 dark:text-violet-200">
          A calibration panel moved this score from {formatScore(calculatedScore)}{" "}
          to {formatScore(calibratedScore)}. Both figures are kept: the reasons
          given are recorded below.
        </div>
      ) : null}

      {adjusted && adjustments.length === 0 ? (
        <p className="text-sm text-muted-foreground">
          The reason the panel recorded is held with the calibration session,
          which is restricted to the people who run calibration. Ask your
          manager or HR for it — it exists and it is written down.
        </p>
      ) : null}

      {adjustments.length > 0 ? (
        <ul className="divide-y rounded-lg border">
          {adjustments.map((adjustment) => (
            <li key={adjustment.id} className="px-3 py-2">
              <p className="text-sm">
                <span className="font-medium tabular-nums">
                  {formatScore(adjustment.previous_score)} →{" "}
                  {formatScore(adjustment.adjusted_score)}
                </span>{" "}
                <span className="text-muted-foreground">
                  ({adjustment.delta !== null && Number(adjustment.delta) >= 0 ? "+" : ""}
                  {formatScore(adjustment.delta)})
                  {adjustment.session_name ? ` · ${adjustment.session_name}` : ""}
                  {adjustment.adjusted_by_name
                    ? ` · ${adjustment.adjusted_by_name}`
                    : ""}
                </span>
              </p>
              <p className="mt-0.5 text-sm">{adjustment.reason}</p>
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}
