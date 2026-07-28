"use client";

import { useActionState, useState } from "react";
import { toast } from "sonner";

import type { ActionResult } from "@/lib/errors";
import { fail } from "@/lib/errors";
import { explainAbsenceAction } from "@/domains/attendance/actions";
import { createDocumentAction } from "@/domains/documents/actions";
import { getBrowserSupabase } from "@/lib/database/client";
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
import { checkFileSize } from "@/components/documents/document-actions";
import { UPLOAD_ACCEPT } from "@/components/documents/types";

const SELECT_CLASS =
  "border-input h-9 w-full rounded-md border bg-transparent px-3 text-sm shadow-xs";

const ABSENCE_CATEGORIES = [
  { value: "sick", label: "Sick" },
  { value: "family", label: "Family responsibility" },
  { value: "personal", label: "Personal" },
  { value: "transport", label: "Transport problems" },
  { value: "leave_related", label: "Leave related" },
  { value: "other", label: "Other" },
] as const;

/**
 * Explain a detected absence. When the category is "sick" and the medical
 * certificate category exists, an optional certificate can be attached: it
 * is stored first via createDocumentAction (RLS-checked self upload), then
 * linked onto the explanation by id.
 */
export function ExplainAbsenceDialog({
  absenceId,
  dateLabel,
  employeeId,
  medicalCategoryId,
}: {
  absenceId: string;
  dateLabel: string;
  employeeId: string;
  medicalCategoryId: string | null;
}) {
  const [open, setOpen] = useState(false);
  const [category, setCategory] = useState<string>("sick");
  const [fileError, setFileError] = useState<string | null>(null);

  const [state, formAction, pending] = useActionState<
    ActionResult | undefined,
    FormData
  >(async (_prev, formData) => {
    const file = formData.get("file");
    formData.delete("file");

    if (file instanceof File && file.size > 0 && medicalCategoryId) {
      const sizeError = checkFileSize(file);
      if (sizeError) return fail("VALIDATION_ERROR", sizeError);

      const docForm = new FormData();
      docForm.set("employee_id", employeeId);
      docForm.set("category_id", medicalCategoryId);
      docForm.set("title", `Medical certificate – ${dateLabel}`);
      docForm.set("file", file);
      const uploaded = await createDocumentAction(undefined, docForm);
      if (!uploaded.ok) return uploaded;

      // createDocumentAction does not return the id; read back the newest
      // medical certificate we can see for ourselves (RLS-checked).
      const { data: doc } = await getBrowserSupabase()
        .from("documents")
        .select("id")
        .eq("employee_id", employeeId)
        .eq("category_id", medicalCategoryId)
        .order("created_at", { ascending: false })
        .limit(1)
        .maybeSingle();
      if (doc?.id) formData.set("document_id", doc.id);
    }

    const result = await explainAbsenceAction(undefined, formData);
    if (result.ok) {
      toast.success("Explanation submitted for review.");
      setOpen(false);
    }
    return result;
  }, undefined);
  const failure = state && !state.ok ? state : undefined;

  const handleOpenChange = (next: boolean) => {
    setOpen(next);
    if (!next) setFileError(null);
  };

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogTrigger asChild>
        <Button size="sm">Explain</Button>
      </DialogTrigger>
      <DialogContent className="max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Explain your absence</DialogTitle>
          <DialogDescription>
            {dateLabel} — your explanation goes to your manager for review.
          </DialogDescription>
        </DialogHeader>
        <form action={formAction} className="grid gap-4" noValidate>
          <input type="hidden" name="absence_id" value={absenceId} />
          <FormError message={failure?.message} />
          <div className="grid gap-2">
            <Label htmlFor={`abs-category-${absenceId}`}>Category</Label>
            <select
              id={`abs-category-${absenceId}`}
              name="category"
              required
              value={category}
              onChange={(e) => setCategory(e.target.value)}
              className={SELECT_CLASS}
            >
              {ABSENCE_CATEGORIES.map((option) => (
                <option key={option.value} value={option.value}>
                  {option.label}
                </option>
              ))}
            </select>
            <FieldErrors errors={failure?.fieldErrors?.category} />
          </div>
          <div className="grid gap-2">
            <Label htmlFor={`abs-explanation-${absenceId}`}>Explanation</Label>
            <Textarea
              id={`abs-explanation-${absenceId}`}
              name="explanation"
              required
              minLength={5}
              maxLength={1000}
              placeholder="What happened on the day?"
            />
            <FieldErrors errors={failure?.fieldErrors?.explanation} />
          </div>
          {category === "sick" && medicalCategoryId ? (
            <div className="grid gap-2">
              <Label htmlFor={`abs-file-${absenceId}`}>
                Medical certificate{" "}
                <span className="font-normal text-muted-foreground">
                  (optional, up to 10 MB)
                </span>
              </Label>
              <Input
                id={`abs-file-${absenceId}`}
                name="file"
                type="file"
                accept={UPLOAD_ACCEPT}
                onChange={(e) =>
                  setFileError(checkFileSize(e.target.files?.[0]))
                }
              />
              {fileError ? (
                <p className="text-sm text-destructive" role="alert">
                  {fileError}
                </p>
              ) : (
                <FieldErrors errors={failure?.fieldErrors?.file} />
              )}
            </div>
          ) : null}
          <DialogFooter>
            <Button type="submit" disabled={pending || Boolean(fileError)}>
              {pending ? "Submitting…" : "Submit explanation"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
