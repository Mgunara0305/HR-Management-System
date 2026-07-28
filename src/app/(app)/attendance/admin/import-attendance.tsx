"use client";

import { useActionState, useState } from "react";
import { Upload } from "lucide-react";
import { toast } from "sonner";

import type { ActionResult } from "@/lib/errors";
import { importAttendanceCsvAction } from "@/domains/attendance/import-actions";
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

const TEMPLATE =
  "employee_number,date,clock_in,clock_out\nACA-0006,2026-07-20,08:28,17:03\n";

export function ImportAttendanceDialog({ companyId }: { companyId: string }) {
  const [open, setOpen] = useState(false);
  const [state, formAction, pending] = useActionState<
    ActionResult<{ imported: number }> | undefined,
    FormData
  >(async (prev, formData) => {
    const result = await importAttendanceCsvAction(prev, formData);
    if (result.ok) {
      toast.success(`Imported ${result.data.imported} attendance row(s).`);
      setOpen(false);
    }
    return result;
  }, undefined);

  const failure = state && !state.ok ? state : undefined;

  const downloadTemplate = () => {
    const blob = new Blob([TEMPLATE], { type: "text/csv" });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = "attendance-import-template.csv";
    document.body.appendChild(anchor);
    anchor.click();
    anchor.remove();
    URL.revokeObjectURL(url);
  };

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button variant="outline">
          <Upload className="size-4" aria-hidden />
          Import attendance
        </Button>
      </DialogTrigger>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>Import attendance from CSV</DialogTitle>
          <DialogDescription>
            Columns: employee_number, date, clock_in, clock_out. Times are read
            in the company&rsquo;s timezone. If any row is invalid nothing is
            imported — fix the file and try again. Re-running a file is safe:
            duplicate clock events are skipped.
          </DialogDescription>
        </DialogHeader>
        <form action={formAction} className="grid gap-4" noValidate>
          <input type="hidden" name="company_id" value={companyId} />
          <FormError message={failure?.message} />
          <div className="grid gap-2">
            <Label htmlFor="attendance-file">CSV file</Label>
            <Input
              id="attendance-file"
              name="file"
              type="file"
              accept=".csv,text/csv"
              required
            />
            <FieldErrors errors={failure?.fieldErrors?.file} />
          </div>
          <Button
            type="button"
            variant="ghost"
            className="justify-self-start"
            onClick={downloadTemplate}
          >
            Download template
          </Button>
          <DialogFooter>
            <Button type="submit" disabled={pending}>
              {pending ? "Importing…" : "Validate & import"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
