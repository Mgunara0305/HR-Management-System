"use client";

import { useActionState, useState } from "react";
import { useRouter } from "next/navigation";
import { Plus } from "lucide-react";
import { toast } from "sonner";

import { createPayrollRunAction } from "@/domains/payroll/actions";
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
import { RUN_TYPE_OPTIONS } from "./format";

const selectClass =
  "border-input h-9 w-full rounded-md border bg-transparent px-3 text-sm shadow-xs outline-none focus-visible:ring-2 focus-visible:ring-ring/50 disabled:opacity-50";

export interface GroupOption {
  id: string;
  label: string;
}

export interface PeriodOption {
  id: string;
  groupId: string;
  code: string;
  label: string;
}

/**
 * Creates a draft payroll run. Groups and open periods are fetched on the
 * server and filtered here so changing the group narrows the period list
 * without a round trip.
 */
export function NewPayrollRunDialog({
  companyId,
  groups,
  periods,
}: {
  companyId: string;
  groups: GroupOption[];
  periods: PeriodOption[];
}) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [groupId, setGroupId] = useState(groups[0]?.id ?? "");
  const [periodId, setPeriodId] = useState("");
  const [reference, setReference] = useState("");

  const [state, formAction, pending] = useActionState<
    ActionResult<{ runId: string }> | undefined,
    FormData
  >(async (prev, formData) => {
    const result = await createPayrollRunAction(prev, formData);
    if (result.ok) {
      toast.success("Draft payroll run created — calculate it next.");
      setOpen(false);
      router.push(`/payroll/${result.data.runId}`);
    }
    return result;
  }, undefined);

  const failure = state && !state.ok ? state : undefined;
  const field = (name: string) => failure?.fieldErrors?.[name];
  const groupPeriods = periods.filter((period) => period.groupId === groupId);

  const chooseGroup = (value: string) => {
    setGroupId(value);
    setPeriodId("");
    setReference("");
  };

  const choosePeriod = (value: string) => {
    setPeriodId(value);
    const period = periods.find((candidate) => candidate.id === value);
    setReference(period ? `PR-${period.code}` : "");
  };

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button>
          <Plus className="size-4" aria-hidden />
          New payroll run
        </Button>
      </DialogTrigger>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>New payroll run</DialogTitle>
          <DialogDescription>
            A run starts as a draft for one open period of a payroll group.
            Nothing is calculated until you run the calculation in the run
            workspace.
          </DialogDescription>
        </DialogHeader>

        {groups.length === 0 ? (
          <p className="text-sm text-muted-foreground">
            This company has no active payroll group. Create one under payroll
            configuration before starting a run.
          </p>
        ) : (
          <form action={formAction} className="grid gap-4" noValidate>
            <FormError message={failure?.message} />
            <input type="hidden" name="company_id" value={companyId} />

            <div className="grid gap-2">
              <Label htmlFor="run-group">Payroll group</Label>
              <select
                id="run-group"
                name="payroll_group_id"
                required
                value={groupId}
                onChange={(event) => chooseGroup(event.target.value)}
                className={selectClass}
              >
                {groups.map((group) => (
                  <option key={group.id} value={group.id}>
                    {group.label}
                  </option>
                ))}
              </select>
              <FieldErrors errors={field("payroll_group_id")} />
            </div>

            <div className="grid gap-2">
              <Label htmlFor="run-period">Period</Label>
              <select
                id="run-period"
                name="period_id"
                required
                value={periodId}
                onChange={(event) => choosePeriod(event.target.value)}
                disabled={groupPeriods.length === 0}
                className={selectClass}
              >
                <option value="" disabled>
                  {groupPeriods.length === 0
                    ? "No open periods for this group"
                    : "Select a period…"}
                </option>
                {groupPeriods.map((period) => (
                  <option key={period.id} value={period.id}>
                    {period.label}
                  </option>
                ))}
              </select>
              {groupPeriods.length === 0 ? (
                <p className="text-sm text-muted-foreground">
                  Every period of this group is closed or already processing.
                  Open a period in payroll configuration first.
                </p>
              ) : null}
              <FieldErrors errors={field("period_id")} />
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
              <div className="grid gap-2">
                <Label htmlFor="run-type">Run type</Label>
                <select
                  id="run-type"
                  name="run_type"
                  defaultValue="regular"
                  className={selectClass}
                >
                  {RUN_TYPE_OPTIONS.map((option) => (
                    <option key={option.value} value={option.value}>
                      {option.label}
                    </option>
                  ))}
                </select>
                <FieldErrors errors={field("run_type")} />
              </div>
              <div className="grid gap-2">
                <Label htmlFor="run-reference">Reference</Label>
                <Input
                  id="run-reference"
                  name="reference"
                  required
                  minLength={3}
                  maxLength={60}
                  value={reference}
                  onChange={(event) => setReference(event.target.value)}
                  placeholder="PR-2026-07"
                />
                <FieldErrors errors={field("reference")} />
              </div>
            </div>

            <DialogFooter>
              <Button
                type="submit"
                disabled={pending || groupPeriods.length === 0}
              >
                {pending ? "Creating…" : "Create draft run"}
              </Button>
            </DialogFooter>
          </form>
        )}
      </DialogContent>
    </Dialog>
  );
}
