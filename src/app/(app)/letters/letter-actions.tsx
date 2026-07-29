"use client";

import { useActionState, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { FileSignature } from "lucide-react";
import { toast } from "sonner";

import { generateLetterAction } from "@/domains/letters/actions";
import { mergeFieldLabel } from "@/domains/letters/format";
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

const SELECT_CLASS =
  "border-input h-9 w-full rounded-md border bg-transparent px-3 text-sm shadow-xs outline-none focus-visible:ring-2 focus-visible:ring-ring/50 disabled:opacity-50";

export interface EmployeeOption {
  id: string;
  label: string;
}

export interface GenerateTemplateOption {
  templateId: string;
  versionId: string;
  label: string;
  versionNumber: number;
  disclosesCompensation: boolean;
  requiresApproval: boolean;
  /** Declared fields `generate_letter` has no rule for; they must be typed. */
  extraFields: string[];
}

/**
 * Generate a letter from an approved template version.
 *
 * Nothing is rendered here. The database assembles the merge values from the
 * employee record, using only the fields the version declares, and stores the
 * text it produced — which is then the text of the letter, for good.
 */
export function GenerateLetterDialog({
  templates,
  employees,
  canReadCompensation,
}: {
  templates: GenerateTemplateOption[];
  employees: EmployeeOption[];
  canReadCompensation: boolean;
}) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [versionId, setVersionId] = useState("");
  const [extra, setExtra] = useState<Record<string, string>>({});

  const selected = useMemo(
    () => templates.find((template) => template.versionId === versionId) ?? null,
    [templates, versionId],
  );

  const [state, formAction, pending] = useActionState<
    ActionResult<{ letterId: string }> | undefined,
    FormData
  >(async (prev, formData) => {
    const result = await generateLetterAction(prev, formData);
    if (result.ok) {
      toast.success("Letter generated. Read it before it is issued.");
      setOpen(false);
      router.refresh();
      router.push(`/letters/${result.data.letterId}`);
    } else {
      // Surfaced verbatim: the database refuses a letter that discloses pay
      // when the caller lacks the compensation permission.
      toast.error(result.message);
    }
    return result;
  }, undefined);

  const failure = state && !state.ok ? state : undefined;
  const field = (name: string) => failure?.fieldErrors?.[name];

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button size="sm" disabled={templates.length === 0}>
          <FileSignature className="size-4" aria-hidden />
          Generate a letter
        </Button>
      </DialogTrigger>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-xl">
        <DialogHeader>
          <DialogTitle>Generate a letter</DialogTitle>
          <DialogDescription>
            Only an approved template version can produce a letter. The text is
            assembled by the database from the employee record and stored as
            issued; it is never re-rendered afterwards.
          </DialogDescription>
        </DialogHeader>
        <form action={formAction} className="grid gap-4" noValidate>
          <FormError message={failure?.message} />
          <input
            type="hidden"
            name="extra"
            value={JSON.stringify(
              Object.fromEntries(
                (selected?.extraFields ?? []).map((name) => [
                  name,
                  extra[name] ?? "",
                ]),
              ),
            )}
          />

          <div className="grid gap-2">
            <Label htmlFor="letter-template">Template</Label>
            <select
              id="letter-template"
              name="template_version_id"
              required
              value={versionId}
              onChange={(event) => setVersionId(event.target.value)}
              className={SELECT_CLASS}
            >
              <option value="" disabled>
                Select a template…
              </option>
              {templates.map((template) => (
                <option key={template.versionId} value={template.versionId}>
                  {template.label} (version {template.versionNumber})
                </option>
              ))}
            </select>
            <FieldErrors errors={field("template_version_id")} />
          </div>

          {selected?.disclosesCompensation ? (
            <p
              className={
                canReadCompensation
                  ? "rounded-md border border-amber-300 bg-amber-50 px-3 py-2 text-xs text-amber-900 dark:border-amber-900 dark:bg-amber-950 dark:text-amber-200"
                  : "rounded-md border border-destructive/30 bg-destructive/10 px-3 py-2 text-xs text-destructive"
              }
            >
              This template states the employee&rsquo;s pay.{" "}
              {canReadCompensation
                ? "Generating it discloses their salary to whoever the letter is addressed to."
                : "The database will refuse it: disclosing pay needs the compensation permission, which you do not hold."}
            </p>
          ) : null}

          {selected?.requiresApproval ? (
            <p className="rounded-md border px-3 py-2 text-xs text-muted-foreground">
              A letter from this template is created awaiting approval. Somebody
              holding the issue permission has to approve it before it can go
              out.
            </p>
          ) : null}

          <div className="grid gap-2">
            <Label htmlFor="letter-employee">Employee</Label>
            <select
              id="letter-employee"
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

          <div className="grid gap-2">
            <Label htmlFor="letter-addressed-to">Addressed to (optional)</Label>
            <Input
              id="letter-addressed-to"
              name="addressed_to"
              maxLength={200}
              placeholder="To whom it may concern"
            />
            <p className="text-xs text-muted-foreground">
              Left blank, the letter opens “To whom it may concern”.
            </p>
            <FieldErrors errors={field("addressed_to")} />
          </div>

          <div className="grid gap-2">
            <Label htmlFor="letter-purpose">Purpose (optional)</Label>
            <Input
              id="letter-purpose"
              name="purpose"
              maxLength={300}
              placeholder="Why the employee asked for it — a bank, a visa application."
            />
            <FieldErrors errors={field("purpose")} />
          </div>

          {selected && selected.extraFields.length > 0 ? (
            <div className="grid gap-3 rounded-md border p-3">
              <p className="text-sm font-medium">
                Fields this template declares that have to be typed
              </p>
              <p className="text-xs text-muted-foreground">
                These are not on the employee record, so the database has no
                rule for them. A field left blank is substituted with nothing.
              </p>
              {selected.extraFields.map((name) => (
                <div key={name} className="grid gap-2">
                  <Label htmlFor={`letter-extra-${name}`}>
                    {mergeFieldLabel(name)}
                    <span className="ml-1 font-mono text-xs text-muted-foreground">
                      {`{{${name}}}`}
                    </span>
                  </Label>
                  <Input
                    id={`letter-extra-${name}`}
                    value={extra[name] ?? ""}
                    onChange={(event) =>
                      setExtra((current) => ({
                        ...current,
                        [name]: event.target.value,
                      }))
                    }
                    maxLength={500}
                  />
                </div>
              ))}
            </div>
          ) : null}

          <DialogFooter>
            <Button type="submit" disabled={pending}>
              {pending ? "Generating…" : "Generate letter"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
