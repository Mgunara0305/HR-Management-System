"use client";

import { useActionState, useState } from "react";
import { useRouter } from "next/navigation";
import { DoorOpen } from "lucide-react";
import { toast } from "sonner";

import { initiateOffboardingAction } from "@/domains/offboarding/actions";
import { REASON_OPTIONS, todayIso } from "@/domains/offboarding/format";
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

export interface EmployeeOption {
  id: string;
  label: string;
}

/**
 * Open an offboarding case.
 *
 * Nothing is settled here. The clearance list is generated afterwards from what
 * the asset, loan, advance and leave records actually show is outstanding, and
 * the final payment is calculated after that.
 */
export function InitiateCaseDialog({
  companyId,
  employees,
}: {
  companyId: string;
  employees: EmployeeOption[];
}) {
  const router = useRouter();
  const [open, setOpen] = useState(false);

  const [state, formAction, pending] = useActionState<
    ActionResult<{ caseId: string }> | undefined,
    FormData
  >(async (prev, formData) => {
    const result = await initiateOffboardingAction(prev, formData);
    if (result.ok) {
      toast.success("Offboarding case opened.");
      setOpen(false);
      router.refresh();
      router.push(`/offboarding/${result.data.caseId}`);
    }
    return result;
  }, undefined);

  const failure = state && !state.ok ? state : undefined;
  const field = (name: string) => failure?.fieldErrors?.[name];

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button size="sm">
          <DoorOpen className="size-4" aria-hidden />
          Initiate offboarding
        </Button>
      </DialogTrigger>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>Initiate an offboarding</DialogTitle>
          <DialogDescription>
            An employee can have only one case open at a time. The employee
            record is not changed now — it is archived, not deleted, when the
            case is closed at the end.
          </DialogDescription>
        </DialogHeader>
        <form action={formAction} className="grid gap-4" noValidate>
          <FormError message={failure?.message} />
          <input type="hidden" name="company_id" value={companyId} />

          <div className="grid gap-2">
            <Label htmlFor="off-employee">Employee</Label>
            <select
              id="off-employee"
              name="employee_id"
              required
              defaultValue=""
              className={SELECT_CLASS}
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
            <FieldErrors errors={field("employee_id")} />
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <div className="grid gap-2">
              <Label htmlFor="off-reason">Reason for leaving</Label>
              <select
                id="off-reason"
                name="reason"
                defaultValue="resignation"
                className={SELECT_CLASS}
              >
                {REASON_OPTIONS.map((option) => (
                  <option key={option.value} value={option.value}>
                    {option.label}
                  </option>
                ))}
              </select>
              <p className="text-xs text-muted-foreground">
                This sets the employment status when the case is completed.
              </p>
              <FieldErrors errors={field("reason")} />
            </div>
            <div className="grid gap-2">
              <Label htmlFor="off-reference">Reference (optional)</Label>
              <Input
                id="off-reference"
                name="reference"
                maxLength={40}
                placeholder="OFF-2026-001"
              />
              <FieldErrors errors={field("reference")} />
            </div>
          </div>

          <div className="grid gap-2">
            <Label htmlFor="off-reason-detail">
              Detail (optional)
            </Label>
            <Textarea
              id="off-reason-detail"
              name="reason_detail"
              rows={2}
              maxLength={1000}
              placeholder="Anything that has to be on the record about why this person is leaving."
            />
            <FieldErrors errors={field("reason_detail")} />
          </div>

          <div className="grid gap-4 sm:grid-cols-3">
            <div className="grid gap-2">
              <Label htmlFor="off-notice-given">Notice given on</Label>
              <Input id="off-notice-given" name="notice_given_on" type="date" />
              <FieldErrors errors={field("notice_given_on")} />
            </div>
            <div className="grid gap-2">
              <Label htmlFor="off-lwd">Last working day</Label>
              <Input
                id="off-lwd"
                name="last_working_day"
                type="date"
                required
                defaultValue={todayIso()}
              />
              <FieldErrors errors={field("last_working_day")} />
            </div>
            <div className="grid gap-2">
              <Label htmlFor="off-termination">Termination date</Label>
              <Input
                id="off-termination"
                name="termination_date"
                type="date"
                required
                defaultValue={todayIso()}
              />
              <FieldErrors errors={field("termination_date")} />
            </div>
          </div>

          <div className="grid gap-4 sm:grid-cols-3">
            <div className="grid gap-2">
              <Label htmlFor="off-notice-days">Notice period (days)</Label>
              <Input
                id="off-notice-days"
                name="notice_period_days"
                type="number"
                min={0}
                max={3650}
                step={1}
              />
              <FieldErrors errors={field("notice_period_days")} />
            </div>
            <div className="grid gap-2">
              <Label htmlFor="off-notice-worked">Notice worked</Label>
              <select
                id="off-notice-worked"
                name="notice_worked"
                defaultValue=""
                className={SELECT_CLASS}
              >
                <option value="">Not decided</option>
                <option value="yes">Yes</option>
                <option value="no">No</option>
              </select>
              <FieldErrors errors={field("notice_worked")} />
            </div>
            <div className="grid gap-2">
              <Label htmlFor="off-pilon">Payment in lieu of notice</Label>
              <label className="flex h-9 items-center gap-2 text-sm">
                <input
                  id="off-pilon"
                  type="checkbox"
                  name="payment_in_lieu"
                  className="size-4"
                />
                <span className="text-muted-foreground">
                  Notice is being paid, not worked
                </span>
              </label>
              <FieldErrors errors={field("payment_in_lieu")} />
            </div>
          </div>

          <div className="grid gap-2">
            <Label htmlFor="off-handover">Handing over to (optional)</Label>
            <select
              id="off-handover"
              name="handover_to_employee_id"
              defaultValue=""
              className={SELECT_CLASS}
            >
              <option value="">Nobody named yet</option>
              {employees.map((employee) => (
                <option key={employee.id} value={employee.id}>
                  {employee.label}
                </option>
              ))}
            </select>
            <FieldErrors errors={field("handover_to_employee_id")} />
          </div>

          <div className="grid gap-2">
            <Label htmlFor="off-handover-notes">Handover notes (optional)</Label>
            <Textarea
              id="off-handover-notes"
              name="handover_notes"
              rows={2}
              maxLength={4000}
              placeholder="What has to be passed on, and to whom."
            />
            <FieldErrors errors={field("handover_notes")} />
          </div>

          <DialogFooter>
            <Button type="submit" disabled={pending}>
              {pending ? "Opening…" : "Open case"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
