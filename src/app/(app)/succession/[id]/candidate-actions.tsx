"use client";

import { useActionState, useState, useTransition } from "react";
import { Pencil, Plus } from "lucide-react";
import { toast } from "sonner";

import type { ActionResult } from "@/lib/errors";
import {
  nominateSuccessorAction,
  updateSuccessionCandidateAction,
  withdrawSuccessionCandidateAction,
} from "@/domains/succession/actions";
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
import { READINESS_OPTIONS } from "../format";
import type { Option } from "../succession-forms";

const selectClass =
  "border-input h-9 w-full rounded-md border bg-transparent px-3 text-sm shadow-xs outline-none focus-visible:ring-2 focus-visible:ring-ring/50";

export interface CandidateDefaults {
  id: string;
  employeeName: string;
  readiness: string;
  readiness_note: string | null;
  strengths: string | null;
  development_needs: string | null;
  supporting_review_id: string | null;
  last_reviewed_on: string | null;
  status: string;
}

/**
 * The reasoning fields are required on both nomination and amendment. A name on
 * a succession list without a stated basis is an opinion nobody can check, and
 * the person concerned never sees it to correct it.
 */
function ReasoningFields({
  prefix,
  failure,
  strengths,
  developmentNeeds,
  readinessNote,
}: {
  prefix: string;
  failure?: Extract<ActionResult, { ok: false }>;
  strengths?: string | null;
  developmentNeeds?: string | null;
  readinessNote?: string | null;
}) {
  return (
    <>
      <div className="grid gap-2">
        <Label htmlFor={`${prefix}-strengths`}>
          Strengths <span className="text-muted-foreground">(required)</span>
        </Label>
        <Textarea
          id={`${prefix}-strengths`}
          name="strengths"
          rows={3}
          required
          minLength={10}
          maxLength={1000}
          defaultValue={strengths ?? ""}
          placeholder="What this person already brings to the role…"
        />
        <FieldErrors errors={failure?.fieldErrors?.strengths} />
      </div>
      <div className="grid gap-2">
        <Label htmlFor={`${prefix}-needs`}>
          Development needs <span className="text-muted-foreground">(required)</span>
        </Label>
        <Textarea
          id={`${prefix}-needs`}
          name="development_needs"
          rows={3}
          required
          minLength={10}
          maxLength={1000}
          defaultValue={developmentNeeds ?? ""}
          placeholder="What still has to be developed before they could step in…"
        />
        <FieldErrors errors={failure?.fieldErrors?.development_needs} />
      </div>
      <div className="grid gap-2">
        <Label htmlFor={`${prefix}-note`}>Readiness note</Label>
        <Textarea
          id={`${prefix}-note`}
          name="readiness_note"
          rows={2}
          maxLength={1000}
          defaultValue={readinessNote ?? ""}
          placeholder="Why this readiness and not the next one along…"
        />
        <FieldErrors errors={failure?.fieldErrors?.readiness_note} />
      </div>
    </>
  );
}

export function NominateSuccessorDialog({
  criticalRoleId,
  roleTitle,
  employees,
  reviews,
}: {
  criticalRoleId: string;
  roleTitle: string;
  employees: Option[];
  reviews: Option[];
}) {
  const [open, setOpen] = useState(false);
  const [state, formAction, pending] = useActionState<
    ActionResult | undefined,
    FormData
  >(async (prev, formData) => {
    const result = await nominateSuccessorAction(prev, formData);
    if (result.ok) {
      toast.success("Successor nominated.");
      setOpen(false);
    }
    return result;
  }, undefined);
  const failure = state && !state.ok ? state : undefined;

  if (employees.length === 0) {
    return (
      <Button size="sm" disabled title="No employees available to nominate">
        <Plus className="size-4" aria-hidden />
        Nominate successor
      </Button>
    );
  }

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button size="sm">
          <Plus className="size-4" aria-hidden />
          Nominate successor
        </Button>
      </DialogTrigger>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>Nominate a successor for {roleTitle}</DialogTitle>
          <DialogDescription>
            The employee is not told they have been named, and neither is their
            line manager. Record the reasoning as though it will be read back to
            them, because one day it may be.
          </DialogDescription>
        </DialogHeader>
        <form action={formAction} className="grid gap-4" noValidate>
          <input type="hidden" name="critical_role_id" value={criticalRoleId} />
          <FormError message={failure?.message} />
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="grid gap-2">
              <Label htmlFor={`nom-employee-${criticalRoleId}`}>Employee</Label>
              <select
                id={`nom-employee-${criticalRoleId}`}
                name="employee_id"
                required
                defaultValue=""
                className={selectClass}
              >
                <option value="" disabled>
                  Select an employee…
                </option>
                {employees.map((employee) => (
                  <option key={employee.id} value={employee.id}>
                    {employee.label}
                  </option>
                ))}
              </select>
              <FieldErrors errors={failure?.fieldErrors?.employee_id} />
            </div>
            <div className="grid gap-2">
              <Label htmlFor={`nom-readiness-${criticalRoleId}`}>Readiness</Label>
              <select
                id={`nom-readiness-${criticalRoleId}`}
                name="readiness"
                defaultValue="developing"
                className={selectClass}
              >
                {READINESS_OPTIONS.map((option) => (
                  <option key={option.value} value={option.value}>
                    {option.label}
                  </option>
                ))}
              </select>
              <FieldErrors errors={failure?.fieldErrors?.readiness} />
            </div>
            <div className="grid gap-2">
              <Label htmlFor={`nom-review-${criticalRoleId}`}>Supporting review</Label>
              <select
                id={`nom-review-${criticalRoleId}`}
                name="supporting_review_id"
                defaultValue=""
                className={selectClass}
              >
                <option value="">No review attached</option>
                {reviews.map((review) => (
                  <option key={review.id} value={review.id}>
                    {review.label}
                  </option>
                ))}
              </select>
              <FieldErrors errors={failure?.fieldErrors?.supporting_review_id} />
            </div>
            <div className="grid gap-2">
              <Label htmlFor={`nom-reviewed-${criticalRoleId}`}>Last reviewed on</Label>
              <Input
                id={`nom-reviewed-${criticalRoleId}`}
                name="last_reviewed_on"
                type="date"
              />
              <FieldErrors errors={failure?.fieldErrors?.last_reviewed_on} />
            </div>
          </div>
          <ReasoningFields prefix={`nom-${criticalRoleId}`} failure={failure} />
          <DialogFooter>
            <Button type="submit" disabled={pending}>
              {pending ? "Saving…" : "Nominate"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

export function EditCandidateDialog({
  candidate,
  reviews,
}: {
  candidate: CandidateDefaults;
  reviews: Option[];
}) {
  const [open, setOpen] = useState(false);
  const [state, formAction, pending] = useActionState<
    ActionResult | undefined,
    FormData
  >(async (prev, formData) => {
    const result = await updateSuccessionCandidateAction(prev, formData);
    if (result.ok) {
      toast.success("Nomination updated.");
      setOpen(false);
    }
    return result;
  }, undefined);
  const failure = state && !state.ok ? state : undefined;
  const prefix = `cand-${candidate.id}`;

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button variant="outline" size="xs">
          <Pencil className="size-3" aria-hidden />
          Edit
        </Button>
      </DialogTrigger>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>{candidate.employeeName}</DialogTitle>
          <DialogDescription>
            Amend the readiness and the reasoning behind it. Marking someone
            appointed records that they took the role; declined records that they
            were asked and said no.
          </DialogDescription>
        </DialogHeader>
        <form action={formAction} className="grid gap-4" noValidate>
          <input type="hidden" name="candidate_id" value={candidate.id} />
          <FormError message={failure?.message} />
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="grid gap-2">
              <Label htmlFor={`${prefix}-readiness`}>Readiness</Label>
              <select
                id={`${prefix}-readiness`}
                name="readiness"
                defaultValue={candidate.readiness}
                className={selectClass}
              >
                {READINESS_OPTIONS.map((option) => (
                  <option key={option.value} value={option.value}>
                    {option.label}
                  </option>
                ))}
              </select>
              <FieldErrors errors={failure?.fieldErrors?.readiness} />
            </div>
            <div className="grid gap-2">
              <Label htmlFor={`${prefix}-status`}>Status</Label>
              <select
                id={`${prefix}-status`}
                name="status"
                defaultValue={candidate.status === "withdrawn" ? "active" : candidate.status}
                className={selectClass}
              >
                <option value="active">Active</option>
                <option value="appointed">Appointed</option>
                <option value="declined">Declined</option>
              </select>
              <p className="text-xs text-muted-foreground">
                Withdrawing a nomination is a separate action, because it needs a
                reason.
              </p>
              <FieldErrors errors={failure?.fieldErrors?.status} />
            </div>
            <div className="grid gap-2">
              <Label htmlFor={`${prefix}-review`}>Supporting review</Label>
              <select
                id={`${prefix}-review`}
                name="supporting_review_id"
                defaultValue={candidate.supporting_review_id ?? ""}
                className={selectClass}
              >
                <option value="">No review attached</option>
                {reviews.map((review) => (
                  <option key={review.id} value={review.id}>
                    {review.label}
                  </option>
                ))}
              </select>
              <FieldErrors errors={failure?.fieldErrors?.supporting_review_id} />
            </div>
            <div className="grid gap-2">
              <Label htmlFor={`${prefix}-reviewed`}>Last reviewed on</Label>
              <Input
                id={`${prefix}-reviewed`}
                name="last_reviewed_on"
                type="date"
                defaultValue={candidate.last_reviewed_on ?? ""}
              />
              <FieldErrors errors={failure?.fieldErrors?.last_reviewed_on} />
            </div>
          </div>
          <ReasoningFields
            prefix={prefix}
            failure={failure}
            strengths={candidate.strengths}
            developmentNeeds={candidate.development_needs}
            readinessNote={candidate.readiness_note}
          />
          <DialogFooter>
            <Button type="submit" disabled={pending}>
              {pending ? "Saving…" : "Save nomination"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

export function WithdrawCandidateDialog({
  candidateId,
  employeeName,
}: {
  candidateId: string;
  employeeName: string;
}) {
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState("");
  const [pending, startTransition] = useTransition();

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button variant="ghost" size="xs">
          Withdraw
        </Button>
      </DialogTrigger>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>Withdraw {employeeName} from this plan?</DialogTitle>
          <DialogDescription>
            The nomination stays on the record with the reason attached, so the
            history of who was considered — and why they came off the list —
            remains intact.
          </DialogDescription>
        </DialogHeader>
        <div className="grid gap-2">
          <Label htmlFor={`withdraw-cand-${candidateId}`}>
            Reason{" "}
            <span className="text-muted-foreground">
              (required, at least 10 characters)
            </span>
          </Label>
          <Textarea
            id={`withdraw-cand-${candidateId}`}
            value={reason}
            onChange={(event) => setReason(event.target.value)}
            rows={3}
            maxLength={500}
          />
        </div>
        <DialogFooter>
          <Button variant="ghost" disabled={pending} onClick={() => setOpen(false)}>
            Cancel
          </Button>
          <Button
            variant="destructive"
            disabled={pending}
            onClick={() => {
              const trimmed = reason.trim();
              if (trimmed.length < 10) {
                toast.error("Give a reason of at least 10 characters.");
                return;
              }
              startTransition(async () => {
                const result = await withdrawSuccessionCandidateAction(
                  candidateId,
                  trimmed,
                );
                if (result.ok) {
                  toast.success("Nomination withdrawn.");
                  setOpen(false);
                  setReason("");
                } else {
                  toast.error(result.message);
                }
              });
            }}
          >
            {pending ? "Withdrawing…" : "Withdraw nomination"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
