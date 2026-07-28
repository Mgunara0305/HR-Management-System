"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Calculator, CheckCircle2, Lock, Send } from "lucide-react";
import { toast } from "sonner";

import {
  acknowledgeReviewAction,
  calculateReviewScoreAction,
  finaliseReviewAction,
  saveManagerRatingsAction,
  saveSelfAssessmentAction,
  shareReviewAction,
  type RatingLineInput,
} from "@/domains/performance/actions";
import { formatScore } from "@/domains/performance/format";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Badge } from "@/components/ui/badge";

const SELECT_CLASS =
  "border-input h-8 w-full min-w-36 rounded-md border bg-transparent px-2 text-sm shadow-xs outline-none focus-visible:ring-2 focus-visible:ring-ring/50 disabled:opacity-50";

export interface ScalePoint {
  value: number;
  label: string;
  description: string | null;
  evidenceExpectation: string | null;
}

export interface RatingRow {
  /** Goal id or competency id. */
  id: string;
  name: string;
  weight: number;
  detail: string | null;
  selfScore: number | null;
  selfComment: string | null;
  managerScore: number | null;
  managerComment: string | null;
  evidenceCount: number;
}

interface EditableRow extends RatingRow {
  selfScoreText: string;
  managerScoreText: string;
  selfCommentText: string;
  managerCommentText: string;
}

function toEditable(row: RatingRow): EditableRow {
  return {
    ...row,
    selfScoreText: row.selfScore === null ? "" : String(row.selfScore),
    managerScoreText: row.managerScore === null ? "" : String(row.managerScore),
    selfCommentText: row.selfComment ?? "",
    managerCommentText: row.managerComment ?? "",
  };
}

function toInput(rows: EditableRow[], which: "self" | "manager"): RatingLineInput[] {
  return rows.map((row) => {
    const text = which === "self" ? row.selfScoreText : row.managerScoreText;
    const comment = which === "self" ? row.selfCommentText : row.managerCommentText;
    return {
      id: row.id,
      score: text === "" ? null : Number(text),
      comment: comment.trim() === "" ? null : comment.trim(),
    };
  });
}

/**
 * Goal and competency ratings, self beside manager.
 *
 * Every score is a point on the cycle's own scale — the options come from
 * `rating_scale_points`, so nothing here assumes a five-point scale or any
 * other shape. No total is shown: the score is produced by the database when
 * the ratings are calculated.
 */
export function RatingsEditor({
  reviewId,
  points,
  goals,
  competencies,
  selfComment,
  managerComment,
  allowSelfAssessment,
  canRate,
  locked,
}: {
  reviewId: string;
  points: ScalePoint[];
  goals: RatingRow[];
  competencies: RatingRow[];
  selfComment: string | null;
  managerComment: string | null;
  allowSelfAssessment: boolean;
  canRate: boolean;
  locked: boolean;
}) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [goalRows, setGoalRows] = useState(() => goals.map(toEditable));
  const [competencyRows, setCompetencyRows] = useState(() =>
    competencies.map(toEditable),
  );
  const [selfSummary, setSelfSummary] = useState(selfComment ?? "");
  const [managerSummary, setManagerSummary] = useState(managerComment ?? "");

  const editable = canRate && !locked;

  const update = (
    kind: "goal" | "competency",
    id: string,
    patch: Partial<EditableRow>,
  ) => {
    const apply = (rows: EditableRow[]) =>
      rows.map((row) => (row.id === id ? { ...row, ...patch } : row));
    if (kind === "goal") setGoalRows(apply);
    else setCompetencyRows(apply);
  };

  const save = (which: "self" | "manager") => {
    startTransition(async () => {
      const payload = {
        reviewId,
        comment:
          which === "self"
            ? selfSummary.trim() === ""
              ? null
              : selfSummary.trim()
            : managerSummary.trim() === ""
              ? null
              : managerSummary.trim(),
        goals: toInput(goalRows, which),
        competencies: toInput(competencyRows, which),
      };
      const result =
        which === "self"
          ? await saveSelfAssessmentAction(payload)
          : await saveManagerRatingsAction(payload);
      if (result.ok) {
        toast.success(
          which === "self"
            ? "Self-assessment saved."
            : "Ratings saved. Calculate the score to see how they add up.",
        );
        router.refresh();
      } else {
        // Surfaced verbatim: the database refuses, for example, a score that
        // is not a point on this cycle's scale.
        toast.error(result.message);
      }
    });
  };

  const renderTable = (
    kind: "goal" | "competency",
    rows: EditableRow[],
    emptyLabel: string,
  ) => (
    <div className="overflow-x-auto rounded-lg border">
      {rows.length === 0 ? (
        <p className="px-3 py-3 text-sm text-muted-foreground">{emptyLabel}</p>
      ) : (
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead className="min-w-48">
                {kind === "goal" ? "Goal" : "Competency"}
              </TableHead>
              <TableHead className="w-20 text-right">Weight</TableHead>
              <TableHead className="w-20 text-right">Evidence</TableHead>
              <TableHead className="min-w-56">Self</TableHead>
              <TableHead className="min-w-56">Manager</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {rows.map((row) => (
              <TableRow key={row.id}>
                <TableCell className="align-top">
                  <span className="font-medium">{row.name}</span>
                  {row.detail ? (
                    <span className="block text-xs text-muted-foreground">
                      {row.detail}
                    </span>
                  ) : null}
                </TableCell>
                <TableCell className="text-right align-top tabular-nums">
                  {formatScore(row.weight, 2)}
                </TableCell>
                <TableCell className="text-right align-top tabular-nums">
                  {row.evidenceCount === 0 ? (
                    <Badge
                      variant="secondary"
                      className="bg-amber-100 text-amber-900 dark:bg-amber-950 dark:text-amber-200"
                    >
                      None
                    </Badge>
                  ) : (
                    row.evidenceCount
                  )}
                </TableCell>
                <TableCell className="align-top">
                  <div className="grid gap-1">
                    <select
                      aria-label={`Self rating for ${row.name}`}
                      className={SELECT_CLASS}
                      value={row.selfScoreText}
                      disabled={!editable || !allowSelfAssessment}
                      onChange={(event) =>
                        update(kind, row.id, { selfScoreText: event.target.value })
                      }
                    >
                      <option value="">Not rated</option>
                      {points.map((point) => (
                        <option key={point.value} value={point.value}>
                          {point.value} — {point.label}
                        </option>
                      ))}
                    </select>
                    <Textarea
                      aria-label={`Self comment for ${row.name}`}
                      rows={2}
                      maxLength={2000}
                      className="text-sm"
                      value={row.selfCommentText}
                      disabled={!editable || !allowSelfAssessment}
                      onChange={(event) =>
                        update(kind, row.id, { selfCommentText: event.target.value })
                      }
                    />
                  </div>
                </TableCell>
                <TableCell className="align-top">
                  <div className="grid gap-1">
                    <select
                      aria-label={`Manager rating for ${row.name}`}
                      className={SELECT_CLASS}
                      value={row.managerScoreText}
                      disabled={!editable}
                      onChange={(event) =>
                        update(kind, row.id, {
                          managerScoreText: event.target.value,
                        })
                      }
                    >
                      <option value="">Not rated</option>
                      {points.map((point) => (
                        <option key={point.value} value={point.value}>
                          {point.value} — {point.label}
                        </option>
                      ))}
                    </select>
                    <Textarea
                      aria-label={`Manager comment for ${row.name}`}
                      rows={2}
                      maxLength={2000}
                      className="text-sm"
                      value={row.managerCommentText}
                      disabled={!editable}
                      onChange={(event) =>
                        update(kind, row.id, {
                          managerCommentText: event.target.value,
                        })
                      }
                    />
                  </div>
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      )}
    </div>
  );

  return (
    <div className="grid gap-4">
      {locked ? (
        <p className="rounded-md border border-emerald-300 bg-emerald-50 px-3 py-2 text-sm text-emerald-800 dark:border-emerald-900 dark:bg-emerald-950 dark:text-emerald-200">
          This review is finalised. Its ratings and scores are frozen — the
          database refuses any change to them.
        </p>
      ) : null}

      <section className="grid gap-2">
        <h3 className="text-sm font-medium">Goals</h3>
        {renderTable(
          "goal",
          goalRows,
          "No goals have been set for this employee in this cycle, so there is nothing to rate.",
        )}
      </section>

      <section className="grid gap-2">
        <h3 className="text-sm font-medium">Competencies</h3>
        {renderTable(
          "competency",
          competencyRows,
          "No competency framework applies to this employee, so there is nothing to rate.",
        )}
      </section>

      <div className="grid gap-4 lg:grid-cols-2">
        <div className="grid gap-2">
          <Label htmlFor="self-summary">Employee&rsquo;s overall comment</Label>
          <Textarea
            id="self-summary"
            rows={3}
            maxLength={4000}
            value={selfSummary}
            disabled={!editable || !allowSelfAssessment}
            onChange={(event) => setSelfSummary(event.target.value)}
            placeholder={
              allowSelfAssessment
                ? "How the employee sees their own year"
                : "This cycle does not use self-assessment"
            }
          />
        </div>
        <div className="grid gap-2">
          <Label htmlFor="manager-summary">Reviewer&rsquo;s overall comment</Label>
          <Textarea
            id="manager-summary"
            rows={3}
            maxLength={4000}
            value={managerSummary}
            disabled={!editable}
            onChange={(event) => setManagerSummary(event.target.value)}
            placeholder="The reviewer's summary of the year"
          />
        </div>
      </div>

      {editable ? (
        <div className="flex flex-wrap gap-2">
          {allowSelfAssessment ? (
            <Button
              variant="outline"
              disabled={pending}
              onClick={() => save("self")}
            >
              {pending ? "Saving…" : "Save self-assessment"}
            </Button>
          ) : null}
          <Button disabled={pending} onClick={() => save("manager")}>
            {pending ? "Saving…" : "Save manager ratings"}
          </Button>
        </div>
      ) : (
        <p className="text-sm text-muted-foreground">
          You can see this review but not change it.
        </p>
      )}
    </div>
  );
}

/**
 * The controls that move a review along. Each is offered only when the caller
 * could plausibly use it; the database has the final say and its refusals are
 * shown to the user word for word.
 */
export function ReviewStageActions({
  reviewId,
  status,
  hasCalculatedScore,
  canRate,
  canManage,
  isSubject,
}: {
  reviewId: string;
  status: string;
  hasCalculatedScore: boolean;
  canRate: boolean;
  canManage: boolean;
  isSubject: boolean;
}) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [finaliseOpen, setFinaliseOpen] = useState(false);
  const [acknowledgeOpen, setAcknowledgeOpen] = useState(false);
  const [finaliseNote, setFinaliseNote] = useState("");
  const [acknowledgement, setAcknowledgement] = useState("");

  const finalised = status === "finalised";
  const canCalculate = canRate && !finalised;
  const canShare =
    (canRate || canManage) &&
    hasCalculatedScore &&
    ["manager_review", "awaiting_calibration", "calibrated"].includes(status);
  const canFinalise = canManage && !finalised;
  const canAcknowledge = isSubject && status === "shared";

  if (!canCalculate && !canShare && !canFinalise && !canAcknowledge) return null;

  return (
    <div className="flex flex-wrap gap-2">
      {canCalculate ? (
        <Button
          disabled={pending}
          onClick={() =>
            startTransition(async () => {
              const result = await calculateReviewScoreAction(reviewId);
              if (result.ok) {
                toast.success(
                  `Score calculated: ${formatScore(result.data.score)}. The explanation below shows how.`,
                );
                router.refresh();
              } else {
                toast.error(result.message);
              }
            })
          }
        >
          <Calculator className="size-4" aria-hidden />
          {pending ? "Working…" : hasCalculatedScore ? "Recalculate score" : "Calculate score"}
        </Button>
      ) : null}

      {canShare ? (
        <Button
          variant="outline"
          disabled={pending}
          onClick={() =>
            startTransition(async () => {
              const result = await shareReviewAction(reviewId);
              if (result.ok) {
                toast.success("Review shared with the employee.");
                router.refresh();
              } else {
                toast.error(result.message);
              }
            })
          }
        >
          <Send className="size-4" aria-hidden />
          {pending ? "Working…" : "Share with employee"}
        </Button>
      ) : null}

      {canFinalise ? (
        <Dialog open={finaliseOpen} onOpenChange={setFinaliseOpen}>
          <DialogTrigger asChild>
            <Button variant="outline">
              <Lock className="size-4" aria-hidden />
              Finalise
            </Button>
          </DialogTrigger>
          <DialogContent className="sm:max-w-lg">
            <DialogHeader>
              <DialogTitle>Finalise this review?</DialogTitle>
              <DialogDescription>
                Finalising freezes the scores and ratings: they cannot be
                changed afterwards. The database will refuse unless every goal
                has been rated, every top rating carries the evidence this cycle
                requires, and calibration has happened where the cycle demands
                it. Any refusal is shown to you in full.
              </DialogDescription>
            </DialogHeader>
            <div className="grid gap-2">
              <Label htmlFor="finalise-note">Note (optional)</Label>
              <Textarea
                id="finalise-note"
                rows={3}
                maxLength={2000}
                value={finaliseNote}
                onChange={(event) => setFinaliseNote(event.target.value)}
                placeholder="Anything to record with the decision"
              />
            </div>
            <DialogFooter>
              <Button
                variant="ghost"
                disabled={pending}
                onClick={() => setFinaliseOpen(false)}
              >
                Cancel
              </Button>
              <Button
                disabled={pending}
                onClick={() =>
                  startTransition(async () => {
                    const result = await finaliseReviewAction(reviewId, finaliseNote);
                    if (result.ok) {
                      toast.success("Review finalised.");
                      setFinaliseOpen(false);
                      setFinaliseNote("");
                      router.refresh();
                    } else {
                      toast.error(result.message);
                    }
                  })
                }
              >
                {pending ? "Finalising…" : "Finalise review"}
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      ) : null}

      {canAcknowledge ? (
        <Dialog open={acknowledgeOpen} onOpenChange={setAcknowledgeOpen}>
          <DialogTrigger asChild>
            <Button>
              <CheckCircle2 className="size-4" aria-hidden />
              Acknowledge
            </Button>
          </DialogTrigger>
          <DialogContent className="sm:max-w-lg">
            <DialogHeader>
              <DialogTitle>Acknowledge this review</DialogTitle>
              <DialogDescription>
                Acknowledging records that you have seen the review. It is not
                agreement — anything you write here is stored with the review
                and cannot be edited away.
              </DialogDescription>
            </DialogHeader>
            <div className="grid gap-2">
              <Label htmlFor="acknowledgement">Your comment (optional)</Label>
              <Textarea
                id="acknowledgement"
                rows={4}
                maxLength={4000}
                value={acknowledgement}
                onChange={(event) => setAcknowledgement(event.target.value)}
                placeholder="Anything you want recorded alongside this review"
              />
            </div>
            <DialogFooter>
              <Button
                variant="ghost"
                disabled={pending}
                onClick={() => setAcknowledgeOpen(false)}
              >
                Cancel
              </Button>
              <Button
                disabled={pending}
                onClick={() =>
                  startTransition(async () => {
                    const result = await acknowledgeReviewAction(
                      reviewId,
                      acknowledgement,
                    );
                    if (result.ok) {
                      toast.success("Review acknowledged.");
                      setAcknowledgeOpen(false);
                      router.refresh();
                    } else {
                      toast.error(result.message);
                    }
                  })
                }
              >
                {pending ? "Saving…" : "Acknowledge"}
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      ) : null}
    </div>
  );
}
