"use client";

import { useActionState, useState } from "react";
import { useRouter } from "next/navigation";
import { Plus } from "lucide-react";
import { toast } from "sonner";

import type { ActionResult } from "@/lib/errors";
import { submitOvertimeAction } from "@/domains/attendance/actions";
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
  "border-input h-9 w-full rounded-md border bg-transparent px-3 text-sm shadow-xs";

export interface OvertimeTypeOption {
  id: string;
  name: string;
}

/** Yesterday's date in the browser zone as YYYY-MM-DD. */
function yesterdayString(): string {
  const d = new Date();
  d.setDate(d.getDate() - 1);
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

/** Submit an overtime request for yourself. */
export function SubmitOvertimeDialog({
  employeeId,
  types,
}: {
  employeeId: string;
  types: OvertimeTypeOption[];
}) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [state, formAction, pending] = useActionState<
    ActionResult | undefined,
    FormData
  >(async (prev, formData) => {
    const result = await submitOvertimeAction(prev, formData);
    if (result.ok) {
      toast.success("Overtime request submitted.");
      setOpen(false);
      router.refresh();
    }
    return result;
  }, undefined);
  const failure = state && !state.ok ? state : undefined;

  if (types.length === 0) return null;

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button size="sm">
          <Plus className="size-4" aria-hidden />
          Submit overtime
        </Button>
      </DialogTrigger>
      <DialogContent className="max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Submit overtime</DialogTitle>
          <DialogDescription>
            Overtime needs approval before it counts for pay or time off in
            lieu.
          </DialogDescription>
        </DialogHeader>
        <form action={formAction} className="grid gap-4" noValidate>
          <input type="hidden" name="employee_id" value={employeeId} />
          <FormError message={failure?.message} />
          <div className="grid gap-2">
            <Label htmlFor="ot-type">Overtime type</Label>
            <select
              id="ot-type"
              name="overtime_type_id"
              required
              defaultValue={types[0]?.id ?? ""}
              className={SELECT_CLASS}
            >
              {types.map((type) => (
                <option key={type.id} value={type.id}>
                  {type.name}
                </option>
              ))}
            </select>
            <FieldErrors errors={failure?.fieldErrors?.overtime_type_id} />
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="grid gap-2">
              <Label htmlFor="ot-date">Date worked</Label>
              <Input
                id="ot-date"
                name="work_date"
                type="date"
                required
                defaultValue={yesterdayString()}
              />
              <FieldErrors errors={failure?.fieldErrors?.work_date} />
            </div>
            <div className="grid gap-2">
              <Label htmlFor="ot-minutes">Minutes</Label>
              <Input
                id="ot-minutes"
                name="planned_minutes"
                type="number"
                required
                min={15}
                max={720}
                step={15}
                defaultValue={60}
              />
              <FieldErrors errors={failure?.fieldErrors?.planned_minutes} />
            </div>
          </div>
          <div className="grid gap-2">
            <Label htmlFor="ot-reason">Reason</Label>
            <Textarea
              id="ot-reason"
              name="reason"
              required
              minLength={5}
              maxLength={500}
              placeholder="What did the extra time cover?"
            />
            <FieldErrors errors={failure?.fieldErrors?.reason} />
          </div>
          <DialogFooter>
            <Button type="submit" disabled={pending}>
              {pending ? "Submitting…" : "Submit request"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
