"use client";

import { useActionState, useState } from "react";
import { useRouter } from "next/navigation";
import { Plus } from "lucide-react";
import { toast } from "sonner";

import { createDisciplinaryCaseAction } from "@/domains/discipline/actions";
import {
  CASE_CATEGORY_OPTIONS,
  CASE_SEVERITY_OPTIONS,
  todayIso,
} from "@/domains/discipline/format";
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
 * Open a case. Nothing about the process happens here: the allegations, the
 * investigation and the hearing are all recorded on the case afterwards, and
 * the database will not allow a sanction until they have been.
 */
export function NewCaseDialog({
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
    const result = await createDisciplinaryCaseAction(prev, formData);
    if (result.ok) {
      toast.success("Case opened.");
      setOpen(false);
      router.refresh();
      router.push(`/relations/discipline/${result.data.caseId}`);
    }
    return result;
  }, undefined);

  const failure = state && !state.ok ? state : undefined;
  const field = (name: string) => failure?.fieldErrors?.[name];

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button size="sm">
          <Plus className="size-4" aria-hidden />
          New case
        </Button>
      </DialogTrigger>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>Open a disciplinary case</DialogTitle>
          <DialogDescription>
            A case becomes visible to the employee it concerns, the people
            appointed to run it, and holders of discipline permissions. It is
            not visible to their line manager through the reporting line.
          </DialogDescription>
        </DialogHeader>
        <form action={formAction} className="grid gap-4" noValidate>
          <FormError message={failure?.message} />
          <input type="hidden" name="company_id" value={companyId} />

          <div className="grid gap-2">
            <Label htmlFor="case-employee">Employee</Label>
            <select
              id="case-employee"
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
              <Label htmlFor="case-category">Category</Label>
              <select
                id="case-category"
                name="category"
                defaultValue="conduct"
                className={SELECT_CLASS}
              >
                {CASE_CATEGORY_OPTIONS.map((option) => (
                  <option key={option.value} value={option.value}>
                    {option.label}
                  </option>
                ))}
              </select>
              <FieldErrors errors={field("category")} />
            </div>
            <div className="grid gap-2">
              <Label htmlFor="case-severity">Severity</Label>
              <select
                id="case-severity"
                name="severity"
                defaultValue="minor"
                className={SELECT_CLASS}
              >
                {CASE_SEVERITY_OPTIONS.map((option) => (
                  <option key={option.value} value={option.value}>
                    {option.label}
                  </option>
                ))}
              </select>
              <FieldErrors errors={field("severity")} />
            </div>
          </div>

          <div className="grid gap-2">
            <Label htmlFor="case-summary">What the case is about</Label>
            <Textarea
              id="case-summary"
              name="summary"
              rows={3}
              required
              minLength={10}
              maxLength={4000}
              placeholder="A factual summary. The allegations the employee has to answer are recorded separately."
            />
            <FieldErrors errors={field("summary")} />
          </div>

          <div className="grid gap-4 sm:grid-cols-3">
            <div className="grid gap-2">
              <Label htmlFor="case-reported">Reported on</Label>
              <Input
                id="case-reported"
                name="reported_on"
                type="date"
                required
                defaultValue={todayIso()}
              />
              <FieldErrors errors={field("reported_on")} />
            </div>
            <div className="grid gap-2">
              <Label htmlFor="case-incident">Incident date (optional)</Label>
              <Input id="case-incident" name="incident_date" type="date" />
              <FieldErrors errors={field("incident_date")} />
            </div>
            <div className="grid gap-2">
              <Label htmlFor="case-reference">Reference (optional)</Label>
              <Input
                id="case-reference"
                name="reference"
                maxLength={40}
                placeholder="DC-2026-002"
              />
              <FieldErrors errors={field("reference")} />
            </div>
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
