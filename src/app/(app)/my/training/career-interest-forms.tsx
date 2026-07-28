"use client";

import { useActionState, useState, useTransition } from "react";
import { Pencil, Plus, Trash2 } from "lucide-react";
import { toast } from "sonner";

import type { ActionResult } from "@/lib/errors";
import {
  deleteCareerInterestAction,
  saveCareerInterestAction,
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
import { MOBILITY_OPTIONS } from "@/app/(app)/succession/format";

const selectClass =
  "border-input h-9 w-full rounded-md border bg-transparent px-3 text-sm shadow-xs outline-none focus-visible:ring-2 focus-visible:ring-ring/50";

const today = () => new Date().toISOString().slice(0, 10);

export interface PositionOption {
  id: string;
  label: string;
}

export interface CareerInterestDefaults {
  id: string;
  career_path_id: string | null;
  target_position_id: string | null;
  aspiration: string | null;
  mobility: string | null;
  expressed_on: string;
}

/**
 * An employee's own statement about where they want to go. They may add and
 * amend it themselves — the RLS policy on employee_career_interests allows the
 * employee alongside succession managers, and this dialog is that route.
 */
export function CareerInterestDialog({
  employeeId,
  positions,
  paths,
  interest,
}: {
  employeeId: string;
  positions: PositionOption[];
  paths: PositionOption[];
  interest?: CareerInterestDefaults;
}) {
  const [open, setOpen] = useState(false);
  const editing = interest !== undefined;
  const [state, formAction, pending] = useActionState<
    ActionResult | undefined,
    FormData
  >(async (prev, formData) => {
    const result = await saveCareerInterestAction(prev, formData);
    if (result.ok) {
      toast.success(editing ? "Career interest updated." : "Career interest recorded.");
      setOpen(false);
    }
    return result;
  }, undefined);
  const failure = state && !state.ok ? state : undefined;
  const prefix = editing ? `ci-${interest.id}` : "ci-new";

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        {editing ? (
          <Button variant="outline" size="xs">
            <Pencil className="size-3" aria-hidden />
            Edit
          </Button>
        ) : (
          <Button variant="outline" size="sm">
            <Plus className="size-4" aria-hidden />
            Record an interest
          </Button>
        )}
      </DialogTrigger>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>
            {editing ? "Edit your career interest" : "Record a career interest"}
          </DialogTitle>
          <DialogDescription>
            Where you would like your career to go. This is yours to write and to
            change; HR can see it, and it is the only part of succession planning
            you write yourself.
          </DialogDescription>
        </DialogHeader>
        <form action={formAction} className="grid gap-4" noValidate>
          <input type="hidden" name="employee_id" value={employeeId} />
          {editing ? <input type="hidden" name="interest_id" value={interest.id} /> : null}
          <FormError message={failure?.message} />
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="grid gap-2 sm:col-span-2">
              <Label htmlFor={`${prefix}-position`}>Target role</Label>
              <select
                id={`${prefix}-position`}
                name="target_position_id"
                defaultValue={interest?.target_position_id ?? ""}
                className={selectClass}
              >
                <option value="">No specific role</option>
                {positions.map((position) => (
                  <option key={position.id} value={position.id}>
                    {position.label}
                  </option>
                ))}
              </select>
              <FieldErrors errors={failure?.fieldErrors?.target_position_id} />
            </div>
            {paths.length > 0 ? (
              <div className="grid gap-2 sm:col-span-2">
                <Label htmlFor={`${prefix}-path`}>Career path</Label>
                <select
                  id={`${prefix}-path`}
                  name="career_path_id"
                  defaultValue={interest?.career_path_id ?? ""}
                  className={selectClass}
                >
                  <option value="">No published path</option>
                  {paths.map((path) => (
                    <option key={path.id} value={path.id}>
                      {path.label}
                    </option>
                  ))}
                </select>
                <FieldErrors errors={failure?.fieldErrors?.career_path_id} />
              </div>
            ) : null}
            <div className="grid gap-2">
              <Label htmlFor={`${prefix}-mobility`}>Willing to move</Label>
              <select
                id={`${prefix}-mobility`}
                name="mobility"
                defaultValue={interest?.mobility ?? ""}
                className={selectClass}
              >
                <option value="">Not stated</option>
                {MOBILITY_OPTIONS.map((option) => (
                  <option key={option.value} value={option.value}>
                    {option.label}
                  </option>
                ))}
              </select>
              <FieldErrors errors={failure?.fieldErrors?.mobility} />
            </div>
            <div className="grid gap-2">
              <Label htmlFor={`${prefix}-date`}>Recorded on</Label>
              <Input
                id={`${prefix}-date`}
                name="expressed_on"
                type="date"
                required
                defaultValue={interest?.expressed_on ?? today()}
              />
              <FieldErrors errors={failure?.fieldErrors?.expressed_on} />
            </div>
            <div className="grid gap-2 sm:col-span-2">
              <Label htmlFor={`${prefix}-aspiration`}>In your own words</Label>
              <Textarea
                id={`${prefix}-aspiration`}
                name="aspiration"
                rows={4}
                maxLength={1000}
                defaultValue={interest?.aspiration ?? ""}
                placeholder="What you want to be doing, and what would help you get there…"
              />
              <FieldErrors errors={failure?.fieldErrors?.aspiration} />
            </div>
          </div>
          <DialogFooter>
            <Button type="submit" disabled={pending}>
              {pending ? "Saving…" : editing ? "Save interest" : "Record interest"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

export function DeleteCareerInterestButton({ interestId }: { interestId: string }) {
  const [open, setOpen] = useState(false);
  const [pending, startTransition] = useTransition();

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button variant="ghost" size="icon-sm" aria-label="Remove this career interest">
          <Trash2 className="size-4" aria-hidden />
        </Button>
      </DialogTrigger>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Remove this career interest?</DialogTitle>
          <DialogDescription>
            It will no longer be shown to you or to HR. You can record a new one
            at any time.
          </DialogDescription>
        </DialogHeader>
        <DialogFooter>
          <Button variant="ghost" disabled={pending} onClick={() => setOpen(false)}>
            Keep it
          </Button>
          <Button
            variant="destructive"
            disabled={pending}
            onClick={() =>
              startTransition(async () => {
                const result = await deleteCareerInterestAction(interestId);
                if (result.ok) {
                  toast.success("Career interest removed.");
                  setOpen(false);
                } else {
                  toast.error(result.message);
                }
              })
            }
          >
            {pending ? "Removing…" : "Remove"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
