"use client";

import { useActionState, useState } from "react";
import { Upload } from "lucide-react";
import { toast } from "sonner";

import type { ActionResult } from "@/lib/errors";
import { createDocumentAction } from "@/domains/documents/actions";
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
import {
  checkFileSize,
  validateFileInput,
} from "@/components/documents/document-actions";
import {
  UPLOAD_ACCEPT,
  type UploadCategory,
} from "@/components/documents/types";

/**
 * Upload a new document for one employee. The categories offered are decided
 * server-side (all categories for documents.manage holders, self-uploadable
 * ones for the employee) — RLS re-checks the write either way.
 */
export function UploadDocumentDialog({
  employeeId,
  categories,
}: {
  employeeId: string;
  categories: UploadCategory[];
}) {
  const [open, setOpen] = useState(false);
  const [categoryId, setCategoryId] = useState(categories[0]?.id ?? "");
  const [fileError, setFileError] = useState<string | null>(null);
  const [state, formAction, pending] = useActionState<
    ActionResult | undefined,
    FormData
  >(async (prev, formData) => {
    const result = await createDocumentAction(prev, formData);
    if (result.ok) {
      toast.success("Document uploaded.");
      setOpen(false);
    }
    return result;
  }, undefined);

  if (categories.length === 0) return null;

  const failure = state && !state.ok ? state : undefined;
  const selected =
    categories.find((c) => c.id === categoryId) ?? categories[0];
  const requiresExpiry = selected?.requiresExpiry ?? false;

  const handleOpenChange = (next: boolean) => {
    setOpen(next);
    if (!next) setFileError(null);
  };

  const onSubmit = (event: React.FormEvent<HTMLFormElement>) => {
    const error = validateFileInput(event.currentTarget);
    if (error) {
      event.preventDefault();
      setFileError(error);
    } else {
      setFileError(null);
    }
  };

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogTrigger asChild>
        <Button>
          <Upload className="size-4" aria-hidden />
          Upload document
        </Button>
      </DialogTrigger>
      <DialogContent className="max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Upload document</DialogTitle>
          <DialogDescription>
            PDF, image, Word, or Excel files up to 10 MB.
          </DialogDescription>
        </DialogHeader>
        <form
          action={formAction}
          onSubmit={onSubmit}
          className="grid gap-4"
          noValidate
        >
          <input type="hidden" name="employee_id" value={employeeId} />
          <FormError message={failure?.message} />
          <div className="grid gap-2">
            <Label htmlFor="upload-category">Category</Label>
            <select
              id="upload-category"
              name="category_id"
              required
              value={categoryId}
              onChange={(e) => setCategoryId(e.target.value)}
              className="border-input h-9 w-full rounded-md border bg-transparent px-3 text-sm shadow-xs"
            >
              {categories.map((category) => (
                <option key={category.id} value={category.id}>
                  {category.name}
                </option>
              ))}
            </select>
            <FieldErrors errors={failure?.fieldErrors?.category_id} />
          </div>
          <div className="grid gap-2">
            <Label htmlFor="upload-title">Title</Label>
            <Input
              id="upload-title"
              name="title"
              required
              maxLength={200}
              placeholder="e.g. Employment contract 2026"
            />
            <FieldErrors errors={failure?.fieldErrors?.title} />
          </div>
          <div className="grid gap-2">
            <Label htmlFor="upload-expiry">
              Expiry date{" "}
              <span className="font-normal text-muted-foreground">
                {requiresExpiry ? "(required for this category)" : "(optional)"}
              </span>
            </Label>
            <Input
              id="upload-expiry"
              name="expiry_date"
              type="date"
              required={requiresExpiry}
            />
            <FieldErrors errors={failure?.fieldErrors?.expiry_date} />
          </div>
          <div className="grid gap-2">
            <Label htmlFor="upload-file">File</Label>
            <Input
              id="upload-file"
              name="file"
              type="file"
              accept={UPLOAD_ACCEPT}
              required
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
            <Button type="submit" disabled={pending}>
              {pending ? "Uploading…" : "Upload"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
