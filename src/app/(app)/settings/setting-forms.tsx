"use client";

import { useActionState, useState } from "react";
import { Plus } from "lucide-react";
import { toast } from "sonner";

import type { ActionResult } from "@/lib/errors";
import { createSettingAction } from "@/domains/settings/actions";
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

export function CreateSettingDialog({
  companies,
}: {
  companies: { id: string; name: string }[];
}) {
  const [open, setOpen] = useState(false);
  const [state, formAction, pending] = useActionState<
    ActionResult | undefined,
    FormData
  >(async (prev, formData) => {
    const result = await createSettingAction(prev, formData);
    if (result.ok) {
      toast.success("Setting saved.");
      setOpen(false);
    }
    return result;
  }, undefined);

  const failure = state && !state.ok ? state : undefined;
  const today = new Date().toISOString().slice(0, 10);

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button>
          <Plus className="size-4" aria-hidden />
          New setting value
        </Button>
      </DialogTrigger>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>New setting value</DialogTitle>
          <DialogDescription>
            Settings are effective-dated: adding a value with a later
            effective date supersedes the current one without deleting
            history.
          </DialogDescription>
        </DialogHeader>
        <form action={formAction} className="grid gap-4" noValidate>
          <FormError message={failure?.message} />
          <div className="grid gap-2">
            <Label htmlFor="setting-scope">Scope</Label>
            <select
              id="setting-scope"
              name="company_id"
              defaultValue=""
              className="border-input h-9 w-full rounded-md border bg-transparent px-3 text-sm shadow-xs outline-none focus-visible:ring-2 focus-visible:ring-ring/50"
            >
              <option value="">Group (all companies)</option>
              {companies.map((company) => (
                <option key={company.id} value={company.id}>
                  {company.name}
                </option>
              ))}
            </select>
            <FieldErrors errors={failure?.fieldErrors?.company_id} />
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="grid gap-2">
              <Label htmlFor="setting-category">Category</Label>
              <Input
                id="setting-category"
                name="category"
                required
                placeholder="e.g. general"
              />
              <FieldErrors errors={failure?.fieldErrors?.category} />
            </div>
            <div className="grid gap-2">
              <Label htmlFor="setting-key">Key</Label>
              <Input
                id="setting-key"
                name="key"
                required
                placeholder="e.g. date_format"
              />
              <FieldErrors errors={failure?.fieldErrors?.key} />
            </div>
          </div>
          <div className="grid gap-2">
            <Label htmlFor="setting-value">Value</Label>
            <Textarea
              id="setting-value"
              name="value"
              required
              rows={3}
              placeholder='Plain text or JSON, e.g. "DD/MM/YYYY" or {"days": 30}'
            />
            <FieldErrors errors={failure?.fieldErrors?.value} />
          </div>
          <div className="grid gap-2">
            <Label htmlFor="setting-from">Effective from</Label>
            <Input
              id="setting-from"
              name="effective_from"
              type="date"
              required
              defaultValue={today}
            />
            <FieldErrors errors={failure?.fieldErrors?.effective_from} />
          </div>
          <div className="grid gap-2">
            <Label htmlFor="setting-note">Note</Label>
            <Input
              id="setting-note"
              name="note"
              placeholder="Why this value is changing (optional)"
            />
          </div>
          <DialogFooter>
            <Button type="submit" disabled={pending}>
              {pending ? "Saving…" : "Save setting"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
