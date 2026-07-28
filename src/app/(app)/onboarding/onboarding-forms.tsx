"use client";

import { useActionState, useState } from "react";
import { useRouter } from "next/navigation";
import { Plus, ShieldCheck } from "lucide-react";
import { toast } from "sonner";

import {
  createOnboardingPlanAction,
  startProbationAction,
} from "@/domains/onboarding/actions";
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
import { selectClass, today } from "./format";

export interface EmployeeOption {
  id: string;
  label: string;
  /** The employee's own start date, used as the default plan start. */
  startDate: string | null;
}

export interface TemplateOption {
  id: string;
  label: string;
}

/**
 * Build a plan for one new starter from a template. The database refuses a
 * second plan for the same person, so employees who already have one are not
 * offered here.
 */
export function NewOnboardingPlanDialog({
  employees,
  templates,
}: {
  employees: EmployeeOption[];
  templates: TemplateOption[];
}) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [employeeId, setEmployeeId] = useState("");
  const [startDate, setStartDate] = useState(today());

  const [state, formAction, pending] = useActionState<
    ActionResult<{ planId: string }> | undefined,
    FormData
  >(async (prev, formData) => {
    const result = await createOnboardingPlanAction(prev, formData);
    if (result.ok) {
      toast.success("Onboarding plan created from the template.");
      setOpen(false);
      router.push(`/onboarding/${result.data.planId}`);
    } else {
      toast.error(result.message);
    }
    return result;
  }, undefined);

  const failure = state && !state.ok ? state : undefined;
  const field = (name: string) => failure?.fieldErrors?.[name];

  // Picking the person defaults the plan start to their own start date; every
  // task due date is derived from it by the template's day offsets.
  const chooseEmployee = (value: string) => {
    setEmployeeId(value);
    const employee = employees.find((candidate) => candidate.id === value);
    setStartDate(employee?.startDate ?? today());
  };

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button>
          <Plus className="size-4" aria-hidden />
          New onboarding plan
        </Button>
      </DialogTrigger>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>New onboarding plan</DialogTitle>
          <DialogDescription>
            The template&apos;s tasks are copied onto the plan, each due date is
            worked out from the start date, and any task that waits on another
            starts blocked until its predecessor is done.
          </DialogDescription>
        </DialogHeader>

        {employees.length === 0 || templates.length === 0 ? (
          <p className="text-sm text-muted-foreground">
            {templates.length === 0
              ? "This company has no active onboarding template. Create one under templates first."
              : "Every active employee in this company already has an onboarding plan."}
          </p>
        ) : (
          <form action={formAction} className="grid gap-4" noValidate>
            <FormError message={failure?.message} />

            <div className="grid gap-2">
              <Label htmlFor="plan-employee">New starter</Label>
              <select
                id="plan-employee"
                name="employee_id"
                required
                value={employeeId}
                onChange={(event) => chooseEmployee(event.target.value)}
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
              <FieldErrors errors={field("employee_id")} />
            </div>

            <div className="grid gap-2">
              <Label htmlFor="plan-template">Template</Label>
              <select
                id="plan-template"
                name="template_id"
                required
                defaultValue={templates[0]?.id}
                className={selectClass}
              >
                {templates.map((template) => (
                  <option key={template.id} value={template.id}>
                    {template.label}
                  </option>
                ))}
              </select>
              <FieldErrors errors={field("template_id")} />
            </div>

            <div className="grid gap-2">
              <Label htmlFor="plan-start">Start date</Label>
              <Input
                id="plan-start"
                name="start_date"
                type="date"
                required
                value={startDate}
                onChange={(event) => setStartDate(event.target.value)}
              />
              <FieldErrors errors={field("start_date")} />
            </div>

            <DialogFooter>
              <Button type="submit" disabled={pending || employeeId === ""}>
                {pending ? "Creating…" : "Create plan"}
              </Button>
            </DialogFooter>
          </form>
        )}
      </DialogContent>
    </Dialog>
  );
}

/** Default probation length when nothing else is known, in months. */
const DEFAULT_PROBATION_MONTHS = 3;

function addMonths(date: string, months: number): string {
  const parsed = new Date(`${date}T00:00:00Z`);
  if (Number.isNaN(parsed.getTime())) return date;
  parsed.setUTCMonth(parsed.getUTCMonth() + months);
  return parsed.toISOString().slice(0, 10);
}

/**
 * Open a probation period. Only one active or extended probation is allowed per
 * employee — a second attempt is refused by a partial unique index.
 */
export function StartProbationDialog({
  employees,
}: {
  employees: EmployeeOption[];
}) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [employeeId, setEmployeeId] = useState("");
  const [startDate, setStartDate] = useState(today());
  const [endDate, setEndDate] = useState(
    addMonths(today(), DEFAULT_PROBATION_MONTHS),
  );

  const [state, formAction, pending] = useActionState<
    ActionResult<{ probationId: string }> | undefined,
    FormData
  >(async (prev, formData) => {
    const result = await startProbationAction(prev, formData);
    if (result.ok) {
      toast.success("Probation period opened.");
      setOpen(false);
      router.push(`/onboarding/probation/${result.data.probationId}`);
    } else {
      toast.error(result.message);
    }
    return result;
  }, undefined);

  const failure = state && !state.ok ? state : undefined;
  const field = (name: string) => failure?.fieldErrors?.[name];

  const chooseEmployee = (value: string) => {
    setEmployeeId(value);
    const employee = employees.find((candidate) => candidate.id === value);
    const start = employee?.startDate ?? today();
    setStartDate(start);
    setEndDate(addMonths(start, DEFAULT_PROBATION_MONTHS));
  };

  const chooseStart = (value: string) => {
    setStartDate(value);
    setEndDate(addMonths(value, DEFAULT_PROBATION_MONTHS));
  };

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button variant="outline">
          <ShieldCheck className="size-4" aria-hidden />
          Start probation
        </Button>
      </DialogTrigger>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>Start a probation period</DialogTitle>
          <DialogDescription>
            Objectives and check-ins are recorded against the period. Before it
            can be confirmed or failed, every objective has to be assessed and
            the decision has to carry its reasoning.
          </DialogDescription>
        </DialogHeader>

        {employees.length === 0 ? (
          <p className="text-sm text-muted-foreground">
            Every active employee in this company is already on an open
            probation period.
          </p>
        ) : (
          <form action={formAction} className="grid gap-4" noValidate>
            <FormError message={failure?.message} />

            <div className="grid gap-2">
              <Label htmlFor="probation-employee">Employee</Label>
              <select
                id="probation-employee"
                name="employee_id"
                required
                value={employeeId}
                onChange={(event) => chooseEmployee(event.target.value)}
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
              <FieldErrors errors={field("employee_id")} />
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
              <div className="grid gap-2">
                <Label htmlFor="probation-start">Starts</Label>
                <Input
                  id="probation-start"
                  name="start_date"
                  type="date"
                  required
                  value={startDate}
                  onChange={(event) => chooseStart(event.target.value)}
                />
                <FieldErrors errors={field("start_date")} />
              </div>
              <div className="grid gap-2">
                <Label htmlFor="probation-end">Ends</Label>
                <Input
                  id="probation-end"
                  name="end_date"
                  type="date"
                  required
                  value={endDate}
                  onChange={(event) => setEndDate(event.target.value)}
                />
                <FieldErrors errors={field("end_date")} />
              </div>
            </div>

            <DialogFooter>
              <Button type="submit" disabled={pending || employeeId === ""}>
                {pending ? "Starting…" : "Start probation"}
              </Button>
            </DialogFooter>
          </form>
        )}
      </DialogContent>
    </Dialog>
  );
}
