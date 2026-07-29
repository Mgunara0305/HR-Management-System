"use client";

import { useActionState, useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Plus, Settings } from "lucide-react";
import { toast } from "sonner";

import {
  approveTemplateVersionAction,
  saveLetterTemplateAction,
  saveTemplateVersionAction,
} from "@/domains/letters/actions";
import {
  MERGE_FIELDS,
  TEMPLATE_CATEGORY_OPTIONS,
  undeclaredPlaceholders,
} from "@/domains/letters/format";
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

export interface TemplateValues {
  id: string;
  company_id: string | null;
  code: string;
  name: string;
  description: string | null;
  category: string;
  discloses_compensation: boolean;
  requires_approval_to_issue: boolean;
  is_archived: boolean;
}

export interface VersionValues {
  id: string;
  subject: string | null;
  body: string;
  allowed_fields: string[];
  notes: string | null;
}

/**
 * The template's own settings.
 *
 * `discloses_compensation` is the consequential one: it is the flag the
 * database checks at generation time, so a template that states pay must carry
 * it or the compensation permission is never asked for.
 */
export function TemplateSettingsDialog({
  template,
}: {
  template: TemplateValues;
}) {
  const [open, setOpen] = useState(false);

  const [state, formAction, pending] = useActionState<
    ActionResult<{ templateId: string }> | undefined,
    FormData
  >(async (prev, formData) => {
    const result = await saveLetterTemplateAction(prev, formData);
    if (result.ok) {
      toast.success("Template saved.");
      setOpen(false);
    } else {
      toast.error(result.message);
    }
    return result;
  }, undefined);

  const failure = state && !state.ok ? state : undefined;
  const field = (name: string) => failure?.fieldErrors?.[name];

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button variant="outline">
          <Settings className="size-4" aria-hidden />
          Template settings
        </Button>
      </DialogTrigger>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>Template settings</DialogTitle>
          <DialogDescription>
            These apply to every version of the template, including versions
            already approved.
          </DialogDescription>
        </DialogHeader>
        <form action={formAction} className="grid gap-4" noValidate>
          <FormError message={failure?.message} />
          <input type="hidden" name="id" value={template.id} />
          <input
            type="hidden"
            name="company_id"
            value={template.company_id ?? ""}
          />

          <div className="grid gap-4 sm:grid-cols-2">
            <div className="grid gap-2">
              <Label htmlFor="template-code">Code</Label>
              <Input
                id="template-code"
                name="code"
                required
                maxLength={30}
                className="uppercase"
                defaultValue={template.code}
              />
              <FieldErrors errors={field("code")} />
            </div>
            <div className="grid gap-2">
              <Label htmlFor="template-category">Category</Label>
              <select
                id="template-category"
                name="category"
                defaultValue={template.category}
                className={SELECT_CLASS}
              >
                {TEMPLATE_CATEGORY_OPTIONS.map((option) => (
                  <option key={option.value} value={option.value}>
                    {option.label}
                  </option>
                ))}
              </select>
              <FieldErrors errors={field("category")} />
            </div>
          </div>

          <div className="grid gap-2">
            <Label htmlFor="template-name">Name</Label>
            <Input
              id="template-name"
              name="name"
              required
              maxLength={150}
              defaultValue={template.name}
            />
            <FieldErrors errors={field("name")} />
          </div>

          <div className="grid gap-2">
            <Label htmlFor="template-description">Description (optional)</Label>
            <Textarea
              id="template-description"
              name="description"
              rows={2}
              maxLength={500}
              defaultValue={template.description ?? ""}
            />
            <FieldErrors errors={field("description")} />
          </div>

          <div className="grid gap-3 rounded-md border p-3">
            <label className="flex items-start gap-2 text-sm">
              <input
                type="checkbox"
                name="discloses_compensation"
                defaultChecked={template.discloses_compensation}
                className="mt-0.5 size-4"
              />
              <span>
                This template states the employee&rsquo;s pay
                <span className="block text-xs text-muted-foreground">
                  The database refuses to generate it for anyone without the
                  compensation permission, and only then fills the salary
                  fields. Gating on this rather than on the category means a
                  general letter cannot quietly carry a salary.
                </span>
              </span>
            </label>
            <label className="flex items-start gap-2 text-sm">
              <input
                type="checkbox"
                name="requires_approval_to_issue"
                defaultChecked={template.requires_approval_to_issue}
                className="mt-0.5 size-4"
              />
              <span>
                Somebody must approve it before it is issued
                <span className="block text-xs text-muted-foreground">
                  Letters from this template are generated awaiting approval.
                </span>
              </span>
            </label>
            <label className="flex items-start gap-2 text-sm">
              <input
                type="checkbox"
                name="is_archived"
                defaultChecked={template.is_archived}
                className="mt-0.5 size-4"
              />
              <span>
                Archived
                <span className="block text-xs text-muted-foreground">
                  Kept for the letters already generated from it, but not
                  offered for new ones.
                </span>
              </span>
            </label>
          </div>

          <DialogFooter>
            <Button type="submit" disabled={pending}>
              {pending ? "Saving…" : "Save template"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

/**
 * Write a draft version.
 *
 * The declared fields are the whole point of the form: a placeholder for a
 * field that is not declared is left in the letter as `{{field}}`, so the
 * warning below shows exactly what would come out.
 */
export function VersionEditorDialog({
  templateId,
  version,
  triggerLabel,
  triggerVariant,
}: {
  templateId: string;
  version: VersionValues | null;
  triggerLabel: string;
  triggerVariant?: "default" | "outline";
}) {
  const [open, setOpen] = useState(false);
  const [subject, setSubject] = useState(version?.subject ?? "");
  const [body, setBody] = useState(version?.body ?? "");
  const [declared, setDeclared] = useState<string[]>(
    version?.allowed_fields ?? [],
  );
  const [customFields, setCustomFields] = useState(
    (version?.allowed_fields ?? [])
      .filter(
        (name) => !MERGE_FIELDS.some((mergeField) => mergeField.name === name),
      )
      .join(", "),
  );

  const allFields = useMemo(() => {
    const standard = declared.filter((name) =>
      MERGE_FIELDS.some((mergeField) => mergeField.name === name),
    );
    const custom = customFields
      .split(",")
      .map((name) => name.trim())
      .filter(Boolean);
    return [...new Set([...standard, ...custom])];
  }, [declared, customFields]);

  const undeclared = useMemo(
    () => undeclaredPlaceholders(body, subject, allFields),
    [body, subject, allFields],
  );

  const [state, formAction, pending] = useActionState<
    ActionResult<{ versionId: string }> | undefined,
    FormData
  >(async (prev, formData) => {
    const result = await saveTemplateVersionAction(prev, formData);
    if (result.ok) {
      toast.success(
        version ? "Draft saved." : "New draft version created.",
      );
      setOpen(false);
    } else {
      toast.error(result.message);
    }
    return result;
  }, undefined);

  const failure = state && !state.ok ? state : undefined;
  const field = (name: string) => failure?.fieldErrors?.[name];

  const toggle = (name: string, checked: boolean) =>
    setDeclared((current) =>
      checked
        ? [...new Set([...current, name])]
        : current.filter((value) => value !== name),
    );

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button variant={triggerVariant ?? "default"}>
          {version ? null : <Plus className="size-4" aria-hidden />}
          {triggerLabel}
        </Button>
      </DialogTrigger>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-3xl">
        <DialogHeader>
          <DialogTitle>
            {version ? "Edit the draft" : "New version"}
          </DialogTitle>
          <DialogDescription>
            Only a draft can be edited. Approving a version freezes its wording
            and its declared fields, because letters were generated from that
            text.
          </DialogDescription>
        </DialogHeader>
        <form action={formAction} className="grid gap-4" noValidate>
          <FormError message={failure?.message} />
          <input type="hidden" name="template_id" value={templateId} />
          <input type="hidden" name="version_id" value={version?.id ?? ""} />
          <input
            type="hidden"
            name="allowed_fields"
            value={allFields.join(",")}
          />

          <div className="grid gap-2">
            <Label htmlFor="version-subject">Subject (optional)</Label>
            <Input
              id="version-subject"
              name="subject"
              maxLength={300}
              value={subject}
              onChange={(event) => setSubject(event.target.value)}
              placeholder="Confirmation of employment — {{employee_name}}"
            />
            <FieldErrors errors={field("subject")} />
          </div>

          <div className="grid gap-2">
            <Label htmlFor="version-body">Body</Label>
            <Textarea
              id="version-body"
              name="body"
              required
              rows={14}
              maxLength={20000}
              value={body}
              onChange={(event) => setBody(event.target.value)}
              className="font-mono text-xs"
              placeholder="{{addressed_to}}&#10;&#10;This is to confirm that {{employee_name}} …"
            />
            <FieldErrors errors={field("body")} />
          </div>

          <div className="grid gap-3 rounded-md border p-3">
            <div>
              <p className="text-sm font-medium">Declared merge fields</p>
              <p className="text-xs text-muted-foreground">
                A placeholder is only substituted if its field is declared here.
                Anything not declared is left in the letter as{" "}
                <span className="font-mono">{"{{field}}"}</span>, visible to
                whoever reads it.
              </p>
            </div>
            <div className="grid gap-2 sm:grid-cols-2">
              {MERGE_FIELDS.map((mergeField) => (
                <label
                  key={mergeField.name}
                  className="flex items-start gap-2 text-sm"
                >
                  <input
                    type="checkbox"
                    checked={declared.includes(mergeField.name)}
                    onChange={(event) =>
                      toggle(mergeField.name, event.target.checked)
                    }
                    className="mt-0.5 size-4"
                  />
                  <span>
                    <span className="font-mono text-xs">
                      {`{{${mergeField.name}}}`}
                    </span>
                    <span className="block text-xs text-muted-foreground">
                      {mergeField.description}
                    </span>
                  </span>
                </label>
              ))}
            </div>
            <div className="grid gap-2">
              <Label htmlFor="version-custom-fields">
                Other fields, comma separated (optional)
              </Label>
              <Input
                id="version-custom-fields"
                value={customFields}
                onChange={(event) => setCustomFields(event.target.value)}
                placeholder="reference_number, contract_end"
              />
              <p className="text-xs text-muted-foreground">
                The database has no rule for these, so whoever generates the
                letter has to type their values.
              </p>
              <FieldErrors errors={field("allowed_fields")} />
            </div>
          </div>

          {undeclared.length > 0 ? (
            <p
              role="alert"
              className="rounded-md border border-amber-300 bg-amber-50 px-3 py-2 text-sm text-amber-900 dark:border-amber-900 dark:bg-amber-950 dark:text-amber-200"
            >
              {undeclared.length === 1
                ? "This placeholder is"
                : "These placeholders are"}{" "}
              used but not declared, and will appear in the letter exactly as
              written:{" "}
              <span className="font-mono">
                {undeclared.map((name) => `{{${name}}}`).join(" ")}
              </span>
            </p>
          ) : null}

          <div className="grid gap-2">
            <Label htmlFor="version-notes">Notes (optional)</Label>
            <Textarea
              id="version-notes"
              name="notes"
              rows={2}
              maxLength={1000}
              defaultValue={version?.notes ?? ""}
              placeholder="What changed in this version, and why."
            />
            <FieldErrors errors={field("notes")} />
          </div>

          <DialogFooter>
            <Button type="submit" disabled={pending}>
              {pending ? "Saving…" : version ? "Save draft" : "Create version"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

/** Approve a draft, superseding whichever version it replaces. */
export function ApproveVersionDialog({
  versionId,
  versionNumber,
  supersedes,
}: {
  versionId: string;
  versionNumber: number;
  supersedes: number | null;
}) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [note, setNote] = useState("");
  const [pending, startTransition] = useTransition();

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button size="sm">Approve version</Button>
      </DialogTrigger>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>Approve version {versionNumber}?</DialogTitle>
          <DialogDescription>
            Approving freezes the wording, the subject and the declared fields —
            the database refuses any later change to them, because letters will
            have been generated from this text.
            {supersedes !== null
              ? ` Version ${supersedes} is superseded at the same moment, so there is never more than one approved version.`
              : ""}
          </DialogDescription>
        </DialogHeader>
        <div className="grid gap-2">
          <Label htmlFor={`approve-version-note-${versionId}`}>
            Note (optional)
          </Label>
          <Textarea
            id={`approve-version-note-${versionId}`}
            value={note}
            onChange={(event) => setNote(event.target.value)}
            rows={3}
            maxLength={1000}
            placeholder="What this version changes, and who reviewed it."
          />
        </div>
        <DialogFooter>
          <Button
            variant="ghost"
            disabled={pending}
            onClick={() => setOpen(false)}
          >
            Cancel
          </Button>
          <Button
            disabled={pending}
            onClick={() =>
              startTransition(async () => {
                const result = await approveTemplateVersionAction(
                  versionId,
                  note.trim() || undefined,
                );
                if (result.ok) {
                  toast.success(`Version ${versionNumber} approved.`);
                  setOpen(false);
                  setNote("");
                  router.refresh();
                } else {
                  toast.error(result.message);
                }
              })
            }
          >
            {pending ? "Approving…" : "Approve version"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
