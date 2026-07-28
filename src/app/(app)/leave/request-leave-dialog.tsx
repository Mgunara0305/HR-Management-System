"use client";

import { useActionState, useState, useTransition } from "react";
import { CalendarPlus, Check, X } from "lucide-react";
import { toast } from "sonner";

import { fail, type ActionResult } from "@/lib/errors";
import { submitLeaveRequestAction } from "@/domains/leave/actions";
import {
  createLeaveDocumentAction,
  previewLeaveDaysAction,
  type LeavePreviewDay,
} from "@/domains/leave/queries-actions";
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
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { FieldErrors, FormError } from "@/components/forms/form-message";
import { checkFileSize } from "@/components/documents/document-actions";
import { UPLOAD_ACCEPT } from "@/components/documents/types";
import { EXCLUSION_LABELS, formatDate, formatDays, humanise } from "./leave-format";

export type LeaveTypeOption = {
  id: string;
  code: string;
  name: string;
};

const SELECT_CLASS =
  "border-input h-9 w-full rounded-md border bg-transparent px-3 text-sm shadow-xs";

type Preview = { days: LeavePreviewDay[]; total: number };

/**
 * Three-step leave request wizard: details → chargeable-day preview →
 * reason + optional supporting document. The request id is generated once
 * per dialog-open so a double-clicked submit collides server-side instead
 * of creating a second request.
 */
export function RequestLeaveDialog({
  employeeId,
  leaveTypes,
}: {
  employeeId: string;
  leaveTypes: LeaveTypeOption[];
}) {
  const [open, setOpen] = useState(false);
  const [step, setStep] = useState<1 | 2 | 3>(1);
  const [requestId, setRequestId] = useState("");
  const [typeId, setTypeId] = useState(leaveTypes[0]?.id ?? "");
  const [startDate, setStartDate] = useState("");
  const [endDate, setEndDate] = useState("");
  const [startHalf, setStartHalf] = useState<"full" | "pm">("full");
  const [endHalf, setEndHalf] = useState<"full" | "am">("full");
  const [hours, setHours] = useState("");
  const [preview, setPreview] = useState<Preview | null>(null);
  const [stepError, setStepError] = useState<string | null>(null);
  const [fileError, setFileError] = useState<string | null>(null);
  const [previewPending, startPreview] = useTransition();

  const selectedType = leaveTypes.find((t) => t.id === typeId);
  const isToil = selectedType?.code === "TOIL";
  const hoursValue = hours.trim() === "" ? null : Number(hours);

  const [state, formAction, submitPending] = useActionState<
    ActionResult<{ total: number }> | undefined,
    FormData
  >(async (_prev, formData) => {
    // Optional supporting document travels first so the request can
    // reference it; failures surface in the same form.
    const file = formData.get("file");
    if (file instanceof File && file.size > 0) {
      const sizeError = checkFileSize(file);
      if (sizeError) return fail("VALIDATION_ERROR", sizeError);
      const docForm = new FormData();
      docForm.set("employee_id", employeeId);
      docForm.set(
        "title",
        `${selectedType?.name ?? "Leave"} supporting document — ${startDate}`,
      );
      docForm.set("file", file);
      const docResult = await createLeaveDocumentAction(docForm);
      if (!docResult.ok) return docResult;
      formData.set("document_id", docResult.data.documentId);
    }
    formData.delete("file");
    const result = await submitLeaveRequestAction(undefined, formData);
    if (result.ok) {
      toast.success(
        `Leave request submitted — ${formatDays(result.data.total)} day(s).`,
      );
      setOpen(false);
    }
    return result;
  }, undefined);

  const failure = state && !state.ok ? state : undefined;

  const handleOpenChange = (next: boolean) => {
    setOpen(next);
    if (next) {
      // Fresh wizard per open; ONE request id for the whole dialog session.
      setRequestId(crypto.randomUUID());
      setStep(1);
      setTypeId(leaveTypes[0]?.id ?? "");
      setStartDate("");
      setEndDate("");
      setStartHalf("full");
      setEndHalf("full");
      setHours("");
      setPreview(null);
      setStepError(null);
      setFileError(null);
    }
  };

  const runPreview = () => {
    if (!typeId || !startDate || !endDate) {
      setStepError("Choose a leave type, a start date, and an end date.");
      return;
    }
    if (endDate < startDate) {
      setStepError("The end date must be on or after the start date.");
      return;
    }
    if (
      isToil &&
      hoursValue !== null &&
      (Number.isNaN(hoursValue) || hoursValue <= 0 || hoursValue > 24)
    ) {
      setStepError("Hours must be between 0.25 and 24, or left blank.");
      return;
    }
    setStepError(null);
    startPreview(async () => {
      const result = await previewLeaveDaysAction(
        employeeId,
        typeId,
        startDate,
        endDate,
        startHalf,
        endHalf,
      );
      if (!result.ok) {
        setStepError(result.message);
        return;
      }
      setPreview(result.data);
      setStep(2);
    });
  };

  if (leaveTypes.length === 0) return null;

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogTrigger asChild>
        <Button>
          <CalendarPlus className="size-4" aria-hidden />
          Request leave
        </Button>
      </DialogTrigger>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>Request leave</DialogTitle>
          <DialogDescription>
            Step {step} of 3 —{" "}
            {step === 1
              ? "choose the type and dates"
              : step === 2
                ? "check the chargeable days"
                : "add a reason and submit"}
          </DialogDescription>
        </DialogHeader>

        {step === 1 ? (
          <div className="grid gap-4">
            <FormError message={stepError} />
            <div className="grid gap-2">
              <Label htmlFor="leave-type">Leave type</Label>
              <select
                id="leave-type"
                value={typeId}
                onChange={(e) => setTypeId(e.target.value)}
                className={SELECT_CLASS}
              >
                {leaveTypes.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.name}
                  </option>
                ))}
              </select>
            </div>
            <div className="grid gap-4 sm:grid-cols-2">
              <div className="grid gap-2">
                <Label htmlFor="leave-start">First day</Label>
                <Input
                  id="leave-start"
                  type="date"
                  value={startDate}
                  onChange={(e) => {
                    const next = e.target.value;
                    setStartDate(next);
                    if (endDate && next && endDate < next) setEndDate(next);
                  }}
                />
              </div>
              <div className="grid gap-2">
                <Label htmlFor="leave-end">Last day</Label>
                <Input
                  id="leave-end"
                  type="date"
                  min={startDate || undefined}
                  value={endDate}
                  onChange={(e) => setEndDate(e.target.value)}
                />
              </div>
            </div>
            <div className="grid gap-4 sm:grid-cols-2">
              <div className="grid gap-2">
                <Label htmlFor="leave-start-half">First day is</Label>
                <select
                  id="leave-start-half"
                  value={startHalf}
                  onChange={(e) =>
                    setStartHalf(e.target.value === "pm" ? "pm" : "full")
                  }
                  className={SELECT_CLASS}
                >
                  <option value="full">Full day</option>
                  <option value="pm">Afternoon only (half day)</option>
                </select>
              </div>
              <div className="grid gap-2">
                <Label htmlFor="leave-end-half">Last day is</Label>
                <select
                  id="leave-end-half"
                  value={endHalf}
                  onChange={(e) =>
                    setEndHalf(e.target.value === "am" ? "am" : "full")
                  }
                  className={SELECT_CLASS}
                >
                  <option value="full">Full day</option>
                  <option value="am">Morning only (half day)</option>
                </select>
              </div>
            </div>
            {isToil ? (
              <div className="grid gap-2">
                <Label htmlFor="leave-hours">
                  Hours{" "}
                  <span className="font-normal text-muted-foreground">
                    (optional)
                  </span>
                </Label>
                <Input
                  id="leave-hours"
                  type="number"
                  min={0.25}
                  max={24}
                  step={0.25}
                  value={hours}
                  onChange={(e) => setHours(e.target.value)}
                  placeholder="e.g. 4"
                />
                <p className="text-xs text-muted-foreground">
                  Enter hours to take time off in lieu by the hour, or leave
                  blank to request whole or half days.
                </p>
              </div>
            ) : null}
            <DialogFooter>
              <Button
                type="button"
                onClick={runPreview}
                disabled={previewPending || !typeId || !startDate || !endDate}
              >
                {previewPending ? "Calculating…" : "Preview days"}
              </Button>
            </DialogFooter>
          </div>
        ) : null}

        {step === 2 && preview ? (
          <div className="grid gap-4">
            <p className="text-sm text-muted-foreground">
              {selectedType?.name} · {formatDate(startDate)} –{" "}
              {formatDate(endDate)}
            </p>
            <div className="overflow-x-auto rounded-lg border">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Date</TableHead>
                    <TableHead>Portion</TableHead>
                    <TableHead>Chargeable</TableHead>
                    <TableHead>Reason</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {preview.days.map((d) => (
                    <TableRow key={d.day}>
                      <TableCell>{formatDate(d.day)}</TableCell>
                      <TableCell>
                        {d.chargeable ? formatDays(d.portion) : "—"}
                      </TableCell>
                      <TableCell>
                        {d.chargeable ? (
                          <Check
                            className="size-4 text-emerald-600"
                            aria-label="Chargeable"
                          />
                        ) : (
                          <X
                            className="size-4 text-muted-foreground"
                            aria-label="Not chargeable"
                          />
                        )}
                      </TableCell>
                      <TableCell className="text-muted-foreground">
                        {d.exclusionReason
                          ? (EXCLUSION_LABELS[d.exclusionReason] ??
                            humanise(d.exclusionReason))
                          : "—"}
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
            <p className="text-sm font-semibold">
              Total chargeable: {formatDays(preview.total)} day(s)
            </p>
            {isToil && hoursValue !== null && !Number.isNaN(hoursValue) ? (
              <p className="text-sm text-muted-foreground">
                You entered {formatDays(hoursValue)} hour(s) — the request will
                be charged as hours (≈ {formatDays(hoursValue / 8)} day
                {hoursValue / 8 === 1 ? "" : "s"}) instead of the table total.
              </p>
            ) : null}
            {preview.total <= 0 && hoursValue === null ? (
              <FormError message="The selected period contains no chargeable days. Adjust the dates and try again." />
            ) : null}
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setStep(1)}>
                Back
              </Button>
              <Button
                type="button"
                onClick={() => setStep(3)}
                disabled={preview.total <= 0 && hoursValue === null}
              >
                Continue
              </Button>
            </DialogFooter>
          </div>
        ) : null}

        {step === 3 ? (
          <form action={formAction} className="grid gap-4" noValidate>
            <input type="hidden" name="request_id" value={requestId} />
            <input type="hidden" name="employee_id" value={employeeId} />
            <input type="hidden" name="leave_type_id" value={typeId} />
            <input type="hidden" name="start_date" value={startDate} />
            <input type="hidden" name="end_date" value={endDate} />
            <input type="hidden" name="start_half" value={startHalf} />
            <input type="hidden" name="end_half" value={endHalf} />
            <input
              type="hidden"
              name="hours"
              value={isToil && hours.trim() !== "" ? hours.trim() : ""}
            />
            <p className="text-sm text-muted-foreground">
              {selectedType?.name} · {formatDate(startDate)} –{" "}
              {formatDate(endDate)} ·{" "}
              {isToil && hoursValue !== null
                ? `${formatDays(hoursValue)} hour(s)`
                : `${formatDays(preview?.total ?? 0)} day(s)`}
            </p>
            <FormError message={failure?.message} />
            <div className="grid gap-2">
              <Label htmlFor="leave-reason">
                Reason{" "}
                <span className="font-normal text-muted-foreground">
                  (optional)
                </span>
              </Label>
              <Textarea
                id="leave-reason"
                name="reason"
                maxLength={500}
                rows={3}
                placeholder="Anything your approver should know"
              />
              <FieldErrors errors={failure?.fieldErrors?.reason} />
            </div>
            <div className="grid gap-2">
              <Label htmlFor="leave-file">
                Supporting document{" "}
                <span className="font-normal text-muted-foreground">
                  (optional — required for some leave types)
                </span>
              </Label>
              <Input
                id="leave-file"
                name="file"
                type="file"
                accept={UPLOAD_ACCEPT}
                onChange={(e) => setFileError(checkFileSize(e.target.files?.[0]))}
              />
              {fileError ? (
                <p className="text-sm text-destructive" role="alert">
                  {fileError}
                </p>
              ) : (
                <FieldErrors errors={failure?.fieldErrors?.file} />
              )}
            </div>
            <DialogFooter>
              <Button
                type="button"
                variant="outline"
                onClick={() => setStep(2)}
                disabled={submitPending}
              >
                Back
              </Button>
              <Button type="submit" disabled={submitPending || !!fileError}>
                {submitPending ? "Submitting…" : "Submit request"}
              </Button>
            </DialogFooter>
          </form>
        ) : null}
      </DialogContent>
    </Dialog>
  );
}
