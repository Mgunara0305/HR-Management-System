"use client";

import { useActionState, useState } from "react";
import { useRouter } from "next/navigation";
import { Plus } from "lucide-react";
import { toast } from "sonner";

import { createPerformanceCycleAction } from "@/domains/performance/actions";
import { CYCLE_TYPE_OPTIONS } from "@/domains/performance/format";
import type { ActionResult } from "@/lib/errors";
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
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { FieldErrors, FormError } from "@/components/forms/form-message";

const SELECT_CLASS =
  "border-input h-9 w-full rounded-md border bg-transparent px-3 text-sm shadow-xs outline-none focus-visible:ring-2 focus-visible:ring-ring/50 disabled:opacity-50";

export interface RatingScaleOption {
  id: string;
  label: string;
  points: string;
}

/**
 * Create a performance cycle.
 *
 * Everything that shapes a score is set here and nowhere else: the weighting
 * between goals and competencies, the rating scale, and the fairness controls
 * the database enforces at finalisation. The two weights must add up to 100 —
 * the cycle table refuses anything else.
 */
export function NewCycleDialog({
  companyId,
  scales,
}: {
  companyId: string;
  scales: RatingScaleOption[];
}) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [goalWeight, setGoalWeight] = useState(70);

  const [state, formAction, pending] = useActionState<
    ActionResult<{ cycleId: string }> | undefined,
    FormData
  >(async (prev, formData) => {
    const result = await createPerformanceCycleAction(prev, formData);
    if (result.ok) {
      toast.success("Cycle created — add participants next.");
      setOpen(false);
      router.push(`/performance/cycles/${result.data.cycleId}`);
    }
    return result;
  }, undefined);

  const failure = state && !state.ok ? state : undefined;
  const field = (name: string) => failure?.fieldErrors?.[name];

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button>
          <Plus className="size-4" aria-hidden />
          New cycle
        </Button>
      </DialogTrigger>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>New performance cycle</DialogTitle>
          <DialogDescription>
            A cycle defines the period being reviewed, the scale ratings are
            given on, how goals and competencies are weighted, and the evidence
            and calibration a review must satisfy before it can be finalised.
          </DialogDescription>
        </DialogHeader>

        {scales.length === 0 ? (
          <p className="text-sm text-muted-foreground">
            No rating scale is available for this company. A cycle cannot be
            created without one — ratings would have no defined meaning.
          </p>
        ) : (
          <form action={formAction} className="grid gap-4" noValidate>
            <FormError message={failure?.message} />
            <input type="hidden" name="company_id" value={companyId} />

            <div className="grid gap-4 sm:grid-cols-2">
              <div className="grid gap-2">
                <Label htmlFor="cycle-code">Code</Label>
                <Input
                  id="cycle-code"
                  name="code"
                  required
                  minLength={2}
                  maxLength={30}
                  placeholder="PC-2027"
                />
                <FieldErrors errors={field("code")} />
              </div>
              <div className="grid gap-2">
                <Label htmlFor="cycle-name">Name</Label>
                <Input
                  id="cycle-name"
                  name="name"
                  required
                  minLength={3}
                  maxLength={150}
                  placeholder="Performance year 2027"
                />
                <FieldErrors errors={field("name")} />
              </div>
            </div>

            <div className="grid gap-4 sm:grid-cols-3">
              <div className="grid gap-2">
                <Label htmlFor="cycle-type">Cycle type</Label>
                <select
                  id="cycle-type"
                  name="cycle_type"
                  defaultValue="annual"
                  className={SELECT_CLASS}
                >
                  {CYCLE_TYPE_OPTIONS.map((option) => (
                    <option key={option.value} value={option.value}>
                      {option.label}
                    </option>
                  ))}
                </select>
                <FieldErrors errors={field("cycle_type")} />
              </div>
              <div className="grid gap-2">
                <Label htmlFor="cycle-start">Period start</Label>
                <Input id="cycle-start" name="period_start" type="date" required />
                <FieldErrors errors={field("period_start")} />
              </div>
              <div className="grid gap-2">
                <Label htmlFor="cycle-end">Period end</Label>
                <Input id="cycle-end" name="period_end" type="date" required />
                <FieldErrors errors={field("period_end")} />
              </div>
            </div>

            <div className="grid gap-2">
              <Label htmlFor="cycle-scale">Rating scale</Label>
              <select
                id="cycle-scale"
                name="rating_scale_id"
                required
                defaultValue={scales[0]?.id ?? ""}
                className={SELECT_CLASS}
              >
                {scales.map((scale) => (
                  <option key={scale.id} value={scale.id}>
                    {scale.label}
                  </option>
                ))}
              </select>
              <p className="text-xs text-muted-foreground">
                {scales[0]?.points}
              </p>
              <FieldErrors errors={field("rating_scale_id")} />
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
              <div className="grid gap-2">
                <Label htmlFor="cycle-goal-weight">Goal weighting (%)</Label>
                <Input
                  id="cycle-goal-weight"
                  name="goal_weight_percent"
                  type="number"
                  min={0}
                  max={100}
                  step={1}
                  required
                  value={goalWeight}
                  onChange={(event) =>
                    setGoalWeight(Number(event.target.value || 0))
                  }
                />
                <FieldErrors errors={field("goal_weight_percent")} />
              </div>
              <div className="grid gap-2">
                <Label htmlFor="cycle-comp-weight">
                  Competency weighting (%)
                </Label>
                <Input
                  id="cycle-comp-weight"
                  name="competency_weight_percent"
                  type="number"
                  min={0}
                  max={100}
                  step={1}
                  required
                  value={Number.isFinite(goalWeight) ? 100 - goalWeight : 0}
                  readOnly
                />
                <p className="text-xs text-muted-foreground">
                  The two weightings must add up to 100%.
                </p>
                <FieldErrors errors={field("competency_weight_percent")} />
              </div>
            </div>

            <fieldset className="grid gap-3 rounded-lg border p-3">
              <legend className="px-1 text-sm font-medium">
                Fairness controls
              </legend>
              <label className="flex items-start gap-2 text-sm">
                <input
                  type="checkbox"
                  name="require_evidence_for_top_ratings"
                  defaultChecked
                  className="mt-0.5"
                />
                <span>
                  Require evidence behind top ratings. The database refuses to
                  finalise a review where a top rating carries less than the
                  minimum below.
                </span>
              </label>
              <div className="grid gap-2 sm:max-w-xs">
                <Label htmlFor="cycle-min-evidence">
                  Minimum evidence items for a top rating
                </Label>
                <Input
                  id="cycle-min-evidence"
                  name="min_evidence_items"
                  type="number"
                  min={0}
                  max={20}
                  defaultValue={1}
                  required
                />
                <FieldErrors errors={field("min_evidence_items")} />
              </div>
              <label className="flex items-start gap-2 text-sm">
                <input
                  type="checkbox"
                  name="require_calibration"
                  defaultChecked
                  className="mt-0.5"
                />
                <span>
                  Require calibration before a review can be finalised.
                </span>
              </label>
              <label className="flex items-start gap-2 text-sm">
                <input
                  type="checkbox"
                  name="allow_self_assessment"
                  defaultChecked
                  className="mt-0.5"
                />
                <span>Allow employees to record a self-assessment.</span>
              </label>
            </fieldset>

            <div className="grid gap-4 sm:grid-cols-3">
              <div className="grid gap-2">
                <Label htmlFor="cycle-sa-due">Self-assessment due</Label>
                <Input id="cycle-sa-due" name="self_assessment_due" type="date" />
                <FieldErrors errors={field("self_assessment_due")} />
              </div>
              <div className="grid gap-2">
                <Label htmlFor="cycle-mr-due">Manager review due</Label>
                <Input id="cycle-mr-due" name="manager_review_due" type="date" />
                <FieldErrors errors={field("manager_review_due")} />
              </div>
              <div className="grid gap-2">
                <Label htmlFor="cycle-cal-due">Calibration due</Label>
                <Input id="cycle-cal-due" name="calibration_due" type="date" />
                <FieldErrors errors={field("calibration_due")} />
              </div>
            </div>

            <DialogFooter>
              <Button type="submit" disabled={pending}>
                {pending ? "Creating…" : "Create cycle"}
              </Button>
            </DialogFooter>
          </form>
        )}
      </DialogContent>
    </Dialog>
  );
}
