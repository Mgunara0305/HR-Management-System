"use client";

import { useActionState, useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Plus, Scale, UserPlus } from "lucide-react";
import { toast } from "sonner";

import {
  addCycleParticipantsAction,
  advanceCycleStatusAction,
  createCalibrationSessionAction,
} from "@/domains/performance/actions";
import {
  COMPARISON_BASIS_OPTIONS,
  cycleCanBeCancelled,
  nextCycleStatus,
  plural,
} from "@/domains/performance/format";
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
  name: string;
  employeeNumber: string | null;
  jobTitle: string | null;
}

export interface LookupOption {
  id: string;
  label: string;
}

/**
 * Stage controls for a cycle. Only the stage the cycle can actually move to
 * next is offered, and self-assessment is skipped when the cycle does not
 * allow one, so the UI never proposes a stage that makes no sense.
 */
export function CycleStageActions({
  cycleId,
  status,
  allowSelfAssessment,
}: {
  cycleId: string;
  status: string;
  allowSelfAssessment: boolean;
}) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [cancelOpen, setCancelOpen] = useState(false);
  const next = nextCycleStatus(status, allowSelfAssessment);

  const move = (value: string, message: string, onDone?: () => void) => {
    startTransition(async () => {
      const result = await advanceCycleStatusAction(
        cycleId,
        value as Parameters<typeof advanceCycleStatusAction>[1],
      );
      if (result.ok) {
        toast.success(message);
        onDone?.();
        router.refresh();
      } else {
        toast.error(result.message);
      }
    });
  };

  if (!next && !cycleCanBeCancelled(status)) return null;

  return (
    <div className="flex flex-wrap gap-2">
      {next ? (
        <Button
          disabled={pending}
          onClick={() => move(next.value, `Cycle moved to ${next.label.toLowerCase()}.`)}
        >
          {pending ? "Working…" : next.label}
        </Button>
      ) : null}

      {cycleCanBeCancelled(status) ? (
        <Dialog open={cancelOpen} onOpenChange={setCancelOpen}>
          <DialogTrigger asChild>
            <Button variant="destructive">Cancel cycle</Button>
          </DialogTrigger>
          <DialogContent className="sm:max-w-lg">
            <DialogHeader>
              <DialogTitle>Cancel this performance cycle?</DialogTitle>
              <DialogDescription>
                Goals, evidence and any reviews already recorded are kept — a
                cancelled cycle simply stops moving forward. Reviews already
                finalised keep their scores.
              </DialogDescription>
            </DialogHeader>
            <DialogFooter>
              <Button
                variant="ghost"
                disabled={pending}
                onClick={() => setCancelOpen(false)}
              >
                Keep the cycle
              </Button>
              <Button
                variant="destructive"
                disabled={pending}
                onClick={() =>
                  move("cancelled", "Cycle cancelled.", () => setCancelOpen(false))
                }
              >
                {pending ? "Working…" : "Cancel cycle"}
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      ) : null}
    </div>
  );
}

/**
 * Add employees to the cycle. Each one gets a review opened for them, with
 * their current line manager as reviewer, so there is always somebody the
 * database will accept ratings from.
 */
export function AddParticipantsDialog({
  cycleId,
  employees,
}: {
  cycleId: string;
  employees: EmployeeOption[];
}) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [search, setSearch] = useState("");
  const [selected, setSelected] = useState<string[]>([]);
  const [pending, startTransition] = useTransition();

  const filtered = useMemo(() => {
    const term = search.trim().toLowerCase();
    if (!term) return employees;
    return employees.filter(
      (employee) =>
        employee.name.toLowerCase().includes(term) ||
        (employee.employeeNumber ?? "").toLowerCase().includes(term),
    );
  }, [employees, search]);

  const toggle = (id: string) => {
    setSelected((current) =>
      current.includes(id)
        ? current.filter((value) => value !== id)
        : [...current, id],
    );
  };

  const submit = () => {
    if (selected.length === 0) {
      toast.error("Choose at least one employee.");
      return;
    }
    startTransition(async () => {
      const result = await addCycleParticipantsAction(cycleId, selected);
      if (result.ok) {
        toast.success(`${plural(result.data.added, "employee")} added to the cycle.`);
        setSelected([]);
        setSearch("");
        setOpen(false);
        router.refresh();
      } else {
        toast.error(result.message);
      }
    });
  };

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button>
          <UserPlus className="size-4" aria-hidden />
          Add participants
        </Button>
      </DialogTrigger>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-xl">
        <DialogHeader>
          <DialogTitle>Add participants</DialogTitle>
          <DialogDescription>
            Everyone added here gets a review opened for them in this cycle.
            People already in the cycle are not listed.
          </DialogDescription>
        </DialogHeader>

        {employees.length === 0 ? (
          <p className="text-sm text-muted-foreground">
            Every employee you can see is already a participant in this cycle.
          </p>
        ) : (
          <div className="grid gap-3">
            <div className="grid gap-2">
              <Label htmlFor="participant-search">Search</Label>
              <Input
                id="participant-search"
                value={search}
                onChange={(event) => setSearch(event.target.value)}
                placeholder="Name or employee number"
              />
            </div>
            <div className="max-h-72 overflow-y-auto rounded-lg border">
              <ul className="divide-y">
                {filtered.map((employee) => (
                  <li key={employee.id}>
                    <label className="flex cursor-pointer items-start gap-2 px-3 py-2 text-sm hover:bg-muted/40">
                      <input
                        type="checkbox"
                        className="mt-1"
                        checked={selected.includes(employee.id)}
                        onChange={() => toggle(employee.id)}
                      />
                      <span className="min-w-0">
                        <span className="font-medium">{employee.name}</span>
                        <span className="block text-xs text-muted-foreground">
                          {employee.employeeNumber ?? "No employee number"}
                          {employee.jobTitle ? ` · ${employee.jobTitle}` : ""}
                        </span>
                      </span>
                    </label>
                  </li>
                ))}
                {filtered.length === 0 ? (
                  <li className="px-3 py-2 text-sm text-muted-foreground">
                    Nobody matches that search.
                  </li>
                ) : null}
              </ul>
            </div>
            <p className="text-xs text-muted-foreground">
              {plural(selected.length, "employee")} selected.
            </p>
          </div>
        )}

        <DialogFooter>
          <Button
            disabled={pending || employees.length === 0}
            onClick={submit}
          >
            {pending ? "Adding…" : "Add to cycle"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/**
 * Open a calibration session for this cycle. The comparison basis is required
 * because a panel that compares people doing materially different jobs is the
 * unfairness calibration is meant to prevent.
 */
export function NewCalibrationSessionDialog({
  cycleId,
  departments,
  grades,
  employees,
}: {
  cycleId: string;
  departments: LookupOption[];
  grades: LookupOption[];
  employees: EmployeeOption[];
}) {
  const router = useRouter();
  const [open, setOpen] = useState(false);

  const [state, formAction, pending] = useActionState<
    ActionResult<{ sessionId: string }> | undefined,
    FormData
  >(async (prev, formData) => {
    const result = await createCalibrationSessionAction(prev, formData);
    if (result.ok) {
      toast.success("Calibration session opened.");
      setOpen(false);
      router.push(`/performance/calibration/${result.data.sessionId}`);
    }
    return result;
  }, undefined);

  const failure = state && !state.ok ? state : undefined;
  const field = (name: string) => failure?.fieldErrors?.[name];

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button variant="outline">
          <Scale className="size-4" aria-hidden />
          New calibration session
        </Button>
      </DialogTrigger>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>New calibration session</DialogTitle>
          <DialogDescription>
            A panel reviews scores side by side on a stated basis. Every
            adjustment it makes keeps the originally calculated score and
            records why it was changed.
          </DialogDescription>
        </DialogHeader>
        <form action={formAction} className="grid gap-4" noValidate>
          <FormError message={failure?.message} />
          <input type="hidden" name="cycle_id" value={cycleId} />

          <div className="grid gap-2">
            <Label htmlFor="session-name">Session name</Label>
            <Input
              id="session-name"
              name="name"
              required
              minLength={3}
              maxLength={150}
              placeholder="Retail operations — 2026"
            />
            <FieldErrors errors={field("name")} />
          </div>

          <div className="grid gap-2">
            <Label htmlFor="session-basis">Comparison basis</Label>
            <select
              id="session-basis"
              name="comparison_basis"
              defaultValue="department"
              className={SELECT_CLASS}
            >
              {COMPARISON_BASIS_OPTIONS.map((option) => (
                <option key={option.value} value={option.value}>
                  {option.label}
                </option>
              ))}
            </select>
            <FieldErrors errors={field("comparison_basis")} />
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <div className="grid gap-2">
              <Label htmlFor="session-department">Department (optional)</Label>
              <select
                id="session-department"
                name="department_id"
                defaultValue=""
                className={SELECT_CLASS}
              >
                <option value="">Not scoped to a department</option>
                {departments.map((department) => (
                  <option key={department.id} value={department.id}>
                    {department.label}
                  </option>
                ))}
              </select>
              <FieldErrors errors={field("department_id")} />
            </div>
            <div className="grid gap-2">
              <Label htmlFor="session-grade">Job grade (optional)</Label>
              <select
                id="session-grade"
                name="grade_id"
                defaultValue=""
                className={SELECT_CLASS}
              >
                <option value="">Not scoped to a grade</option>
                {grades.map((grade) => (
                  <option key={grade.id} value={grade.id}>
                    {grade.label}
                  </option>
                ))}
              </select>
              <FieldErrors errors={field("grade_id")} />
            </div>
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <div className="grid gap-2">
              <Label htmlFor="session-facilitator">Facilitator (optional)</Label>
              <select
                id="session-facilitator"
                name="facilitator_employee_id"
                defaultValue=""
                className={SELECT_CLASS}
              >
                <option value="">Not recorded</option>
                {employees.map((employee) => (
                  <option key={employee.id} value={employee.id}>
                    {employee.name}
                  </option>
                ))}
              </select>
              <FieldErrors errors={field("facilitator_employee_id")} />
            </div>
            <div className="grid gap-2">
              <Label htmlFor="session-date">Scheduled for (optional)</Label>
              <Input id="session-date" name="scheduled_for" type="date" />
              <FieldErrors errors={field("scheduled_for")} />
            </div>
          </div>

          <div className="grid gap-2">
            <Label htmlFor="session-notes">Notes (optional)</Label>
            <Textarea
              id="session-notes"
              name="notes"
              rows={3}
              maxLength={2000}
              placeholder="What this panel is comparing and why"
            />
            <FieldErrors errors={field("notes")} />
          </div>

          <DialogFooter>
            <Button type="submit" disabled={pending}>
              <Plus className="size-4" aria-hidden />
              {pending ? "Opening…" : "Open session"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
