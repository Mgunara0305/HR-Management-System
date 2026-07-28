"use client";

import { useActionState, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { Plus } from "lucide-react";
import { toast } from "sonner";

import { createImprovementPlanAction } from "@/domains/performance/actions";
import { todayIso } from "@/domains/performance/format";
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
import { Textarea } from "@/components/ui/textarea";
import { FieldErrors, FormError } from "@/components/forms/form-message";

const SELECT_CLASS =
  "border-input h-9 w-full rounded-md border bg-transparent px-3 text-sm shadow-xs outline-none focus-visible:ring-2 focus-visible:ring-ring/50 disabled:opacity-50";

export interface PlanEmployeeOption {
  id: string;
  name: string;
  employeeNumber: string | null;
}

export interface PlanReviewOption {
  id: string;
  employeeId: string;
  label: string;
}

/** Three months out, as a sensible default end date for a new plan. */
function defaultEnd(): string {
  const date = new Date();
  date.setMonth(date.getMonth() + 3);
  return date.toISOString().slice(0, 10);
}

/**
 * Start an improvement plan.
 *
 * A plan is a formal record about a person, so the reason, the specific
 * concerns and the support being offered are all required up front — closing
 * it later needs assessed objectives, a recorded check-in and a written
 * outcome, and the database refuses anything less.
 */
export function NewImprovementPlanDialog({
  employees,
  reviews,
  managers,
}: {
  employees: PlanEmployeeOption[];
  reviews: PlanReviewOption[];
  managers: PlanEmployeeOption[];
}) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [employeeId, setEmployeeId] = useState("");

  const employeeReviews = useMemo(
    () => reviews.filter((review) => review.employeeId === employeeId),
    [reviews, employeeId],
  );

  const [state, formAction, pending] = useActionState<
    ActionResult<{ planId: string }> | undefined,
    FormData
  >(async (prev, formData) => {
    const result = await createImprovementPlanAction(prev, formData);
    if (result.ok) {
      toast.success("Improvement plan created as a draft.");
      setOpen(false);
      router.push(`/performance/improvement-plans/${result.data.planId}`);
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
          New plan
        </Button>
      </DialogTrigger>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>New improvement plan</DialogTitle>
          <DialogDescription>
            The plan starts as a draft. Add objectives, start it, hold check-ins
            — the plan can only be closed once every objective has been assessed
            and at least one check-in has been recorded.
          </DialogDescription>
        </DialogHeader>

        {employees.length === 0 ? (
          <p className="text-sm text-muted-foreground">
            No employee is visible to you here, so no plan can be started.
          </p>
        ) : (
          <form action={formAction} className="grid gap-4" noValidate>
            <FormError message={failure?.message} />

            <div className="grid gap-4 sm:grid-cols-2">
              <div className="grid gap-2">
                <Label htmlFor="plan-employee">Employee</Label>
                <select
                  id="plan-employee"
                  name="employee_id"
                  required
                  value={employeeId}
                  onChange={(event) => setEmployeeId(event.target.value)}
                  className={SELECT_CLASS}
                >
                  <option value="" disabled>
                    Choose an employee…
                  </option>
                  {employees.map((employee) => (
                    <option key={employee.id} value={employee.id}>
                      {employee.name}
                      {employee.employeeNumber ? ` (${employee.employeeNumber})` : ""}
                    </option>
                  ))}
                </select>
                <FieldErrors errors={field("employee_id")} />
              </div>
              <div className="grid gap-2">
                <Label htmlFor="plan-review">Linked review (optional)</Label>
                <select
                  id="plan-review"
                  name="review_id"
                  defaultValue=""
                  disabled={employeeReviews.length === 0}
                  className={SELECT_CLASS}
                >
                  <option value="">
                    {employeeReviews.length === 0
                      ? "No review to link"
                      : "Not linked to a review"}
                  </option>
                  {employeeReviews.map((review) => (
                    <option key={review.id} value={review.id}>
                      {review.label}
                    </option>
                  ))}
                </select>
                <FieldErrors errors={field("review_id")} />
              </div>
            </div>

            <div className="grid gap-2">
              <Label htmlFor="plan-reason">Why this plan is being started</Label>
              <Textarea
                id="plan-reason"
                name="reason"
                rows={2}
                required
                minLength={10}
                maxLength={2000}
              />
              <FieldErrors errors={field("reason")} />
            </div>

            <div className="grid gap-2">
              <Label htmlFor="plan-concerns">The specific concerns</Label>
              <Textarea
                id="plan-concerns"
                name="concerns"
                rows={3}
                required
                minLength={10}
                maxLength={4000}
                placeholder="What has been observed, with dates and examples"
              />
              <FieldErrors errors={field("concerns")} />
            </div>

            <div className="grid gap-2">
              <Label htmlFor="plan-support">Support being offered (optional)</Label>
              <Textarea
                id="plan-support"
                name="support_offered"
                rows={2}
                maxLength={4000}
                placeholder="Training, coaching, changes to workload"
              />
              <FieldErrors errors={field("support_offered")} />
            </div>

            <div className="grid gap-4 sm:grid-cols-3">
              <div className="grid gap-2">
                <Label htmlFor="plan-start">Start date</Label>
                <Input
                  id="plan-start"
                  name="start_date"
                  type="date"
                  required
                  defaultValue={todayIso()}
                />
                <FieldErrors errors={field("start_date")} />
              </div>
              <div className="grid gap-2">
                <Label htmlFor="plan-end">End date</Label>
                <Input
                  id="plan-end"
                  name="end_date"
                  type="date"
                  required
                  defaultValue={defaultEnd()}
                />
                <FieldErrors errors={field("end_date")} />
              </div>
              <div className="grid gap-2">
                <Label htmlFor="plan-frequency">Check-in every (days)</Label>
                <Input
                  id="plan-frequency"
                  name="review_frequency_days"
                  type="number"
                  min={1}
                  max={180}
                  defaultValue={14}
                  required
                />
                <FieldErrors errors={field("review_frequency_days")} />
              </div>
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
              <div className="grid gap-2">
                <Label htmlFor="plan-manager">Manager (optional)</Label>
                <select
                  id="plan-manager"
                  name="manager_employee_id"
                  defaultValue=""
                  className={SELECT_CLASS}
                >
                  <option value="">Not recorded</option>
                  {managers.map((manager) => (
                    <option key={manager.id} value={manager.id}>
                      {manager.name}
                    </option>
                  ))}
                </select>
                <FieldErrors errors={field("manager_employee_id")} />
              </div>
              <div className="grid gap-2">
                <Label htmlFor="plan-hr">HR contact (optional)</Label>
                <select
                  id="plan-hr"
                  name="hr_employee_id"
                  defaultValue=""
                  className={SELECT_CLASS}
                >
                  <option value="">Not recorded</option>
                  {managers.map((manager) => (
                    <option key={manager.id} value={manager.id}>
                      {manager.name}
                    </option>
                  ))}
                </select>
                <FieldErrors errors={field("hr_employee_id")} />
              </div>
            </div>

            <div className="grid gap-2 sm:max-w-xs">
              <Label htmlFor="plan-reference">Reference (optional)</Label>
              <Input
                id="plan-reference"
                name="reference"
                maxLength={40}
                placeholder="PIP-2026-004"
              />
              <FieldErrors errors={field("reference")} />
            </div>

            <DialogFooter>
              <Button type="submit" disabled={pending}>
                {pending ? "Creating…" : "Create plan"}
              </Button>
            </DialogFooter>
          </form>
        )}
      </DialogContent>
    </Dialog>
  );
}
